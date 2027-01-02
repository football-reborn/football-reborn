// Every gameplay value of docs/world-model.md, one object per rule, named by its ID. No other engine
// module holds a gameplay literal; constants.test.ts compares this file with the document.
export { LEAGUE_SIZE } from '@football-reborn/contract'
/** WM-226: developing and motivating, measured by the contract on each coach's real career; implemented by contract coachAttributes. */
export { WM226 } from '@football-reborn/contract'

/** WM-1: stars(x) = clamp(ceil(x / divisor + offset) / halves, min, max); implemented by contract toStars. */
export const WM1 = { divisor: 19, offset: 0.3, halves: 2, min: 0.5, max: 7.0 } as const
/** WM-2: clone fidelity F ~ triangular. */
export const WM2 = { min: 0.80, mode: 0.92, max: 1.00 } as const
/** WM-3: potential = clamp(round(DNA × F × (1 + ε)), min, max), ε ~ U(−noise, +noise). */
export const WM3 = { noise: 0.06, min: 1, max: 255 } as const
/** WM-5: age curves; the rising line is anchored at baseAge and floored, the decline floored. */
export const WM5 = {
  curves: {
    physical: { f16: 0.70, plateau: [23, 27], decline: 0.030 },
    technical: { f16: 0.65, plateau: [25, 29], decline: 0.020 },
    mental: { f16: 0.60, plateau: [27, 32], decline: 0.012 },
    tactical: { f16: 0.55, plateau: [27, 32], decline: 0.012 },
    goalkeeping: { f16: 0.60, plateau: [27, 32], decline: 0.020 },
  },
  baseAge: 16,
  risingFloor: 0.40,
  declineFloor: 0.30,
} as const
/**
 * WM-6: realisation R and its growth score G = (professionalism + ambition) / 2; z(G) on the clones' scale, the DNA mean and
 * sd × the mean fidelity of WM-2.
 */
export const WM6 = { base: 0.93, perZ: 0.03, sd: 0.025, min: 0.82, max: 1.00, gMean: 178.2, gSd: 34.3 } as const
/** WM-7: devShift = clamp(perZ × z(G), −max, +max) years. */
export const WM7 = { perZ: 0.5, max: 1 } as const
/** WM-8: declineMult = clamp(1 − perZ × z(naturalFitness) − profPerZ × z(professionalism), min, max), z on the clones' scale. */
export const WM8 = { perZ: 0.3, profPerZ: 0.15, min: 0.5, max: 1.5, nfMean: 184.6, nfSd: 31.3, profMean: 180.5, profSd: 34.9 } as const
/** WM-10: draftScore = slot value from adultAge, nowWeight × (now + projected) up to youthMaxAge. */
export const WM10 = { youthMaxAge: 21, adultAge: 22, nowWeight: 0.5 } as const
/** WM-11: a projected value is at most max; no projected peak and no draw. */
export const WM11 = { max: 255 } as const
/** WM-12: pool per role = round(WM-15 quota × league size × factor). */
export const WM12 = { factor: 1.2 } as const
/** WM-13: pool ages, whole years uniform within each band; shares in percent. */
export const WM13 = {
  bands: [{ from: 18, to: 23, pct: 40 }, { from: 24, to: 29, pct: 40 }, { from: 30, to: 34, pct: 20 }],
} as const
/** WM-14: sampling weight for statureScore minStature–maxStature (0 outside); one living clone per DNA. */
export const WM14 = { weight: 1.0, minStature: 4.0, maxStature: 7.0, livingPerDna: 1 } as const
/** WM-15: season-1 quota per role; two academy cohorts of `cohort` clones at `ages`. */
export const WM15 = { quota: { P: 3, D: 8, M: 8, F: 6 }, academy: { cohort: 40, ages: [14, 15] } } as const
/**
 * WM-16 (DEC-64): the 18 places, per role, every club holds before the draft (its ex-players in the four-league world, WM-144,
 * then clones drawn at random from the pool), and the draft's rounds by role, one pick per club a round.
 */
export const WM16 = { start: { P: 2, D: 6, M: 6, F: 4 }, rounds: ['P', 'D', 'D', 'M', 'M', 'F', 'F'] } as const
/** WM-19: proficiency levels of the DEC-6 fallback. */
export const WM19 = { main: 4, goalkeeperCross: 1, sameLine: 2, adjacentSameSide: 2, elsewhere: 1, footedSide: 3, libero: { from: 'CDF', step: 1 } } as const
/**
 * WM-20: multiplier on phase ratings by proficiency level; a level L is the value perLevel × (L − 1) on 0–255, and the factor
 * of a value lies on the straight line between those of the levels around it.
 */
export const WM20 = { factor: { 4: 1.00, 3: 0.96, 2: 0.90, 1: 0.75 }, perLevel: 85 } as const
/** WM-21: phase ratings as weighted means of current sub-attributes. */
export const WM21 = {
  weights: {
    attack: { finishing: 3, offTheBall: 2, composure: 2, dribbling: 1, ballControl: 1, acceleration: 1, pace: 1, heading: 1, longShots: 1, decisions: 1, agility: 1, balance: 1 },
    midfield: { shortPassing: 3, vision: 2, ballControl: 2, decisions: 2, thinkingSpeed: 1, longPassing: 1, workRate: 1, stamina: 1, positioning: 1, dribbling: 1 },
    defence: { marking: 2, tackling: 2, positioning: 2, anticipation: 2, concentration: 1, strength: 1, heading: 1, sliding: 1, pace: 1, elevation: 1, communication: 1, gameReading: 1 },
    goalkeeping: { reflexes: 2, shotStopping: 2, gkPositioning: 2, handling: 1, parrying: 1, oneOnOnes: 1, aerialCommand: 1, concentration: 1, composure: 1, reactions: 1, sweeping: 1 },
  },
} as const
/** WM-22: slot weights [attack, midfield, defence, goalkeeping]; team phase line-count exponent. */
export const WM22 = {
  slots: {
    GK: [0, 0, 0, 1],
    LDF: [0.4, 0.35, 0.8, 0], CDF: [0.05, 0.2, 1, 0], RDF: [0.4, 0.35, 0.8, 0],
    LDM: [0.15, 0.8, 0.5, 0], CDM: [0.1, 0.8, 0.6, 0], RDM: [0.15, 0.8, 0.5, 0],
    LMF: [0.7, 0.8, 0.2, 0], CMF: [0.3, 1, 0.3, 0], RMF: [0.7, 0.8, 0.2, 0],
    LAM: [1.1, 0.4, 0.05, 0], CAM: [0.8, 0.6, 0.05, 0], RAM: [1.1, 0.4, 0.05, 0],
    LFW: [1.1, 0.3, 0.05, 0], CFW: [1, 0.15, 0, 0], RFW: [1.1, 0.3, 0.05, 0],
    LIB: [0.1, 0.5, 1, 0],
  },
  lineExp: 0.6,
} as const
/**
 * WM-36: retirement probability at rollover, in percent, read on the role's table at the age after ageing minus the longevity
 * shift (WM-189), linear between whole ages, 0 at `from` − 1 and below and the last value past the table; 0 below `from`;
 * a free agent retires after freeAgentSeasons unsigned seasons, worldFreeAgentSeasons in a world of several leagues (WM-248).
 */
export const WM36 = {
  outfieldPct: {
    30: 1, 31: 3.5, 32: 6, 33: 8.5, 34: 11, 35: 17, 36: 23, 37: 29, 38: 35, 39: 41, 40: 47, 41: 53, 42: 59, 43: 65, 44: 71, 45: 77,
    46: 83, 47: 89, 48: 95,
  },
  goalkeeperPct: {
    30: 0.5, 31: 2, 32: 3.5, 33: 5, 34: 6.5, 35: 8, 36: 9.5, 37: 11, 38: 17, 39: 23, 40: 29, 41: 35, 42: 41, 43: 47, 44: 53, 45: 59,
    46: 65, 47: 71, 48: 77, 49: 83, 50: 89, 51: 95,
  },
  from: 30, freeAgentSeasons: 3, worldFreeAgentSeasons: 2,
} as const
/** WM-37: youth intake per season, age and role split (also the WM-15 academy seed cohorts); `league`, each league of two divisions in the four-league world. */
export const WM37 = { perSeason: 40, age: 14, split: { P: 5, D: 13, M: 13, F: 9 }, league: { perSeason: 80, split: { P: 10, D: 26, M: 26, F: 18 } } } as const
/** WM-38: youth draft rounds, one pick per club per round, the same order each round. */
export const WM38 = { rounds: 2, picksPerRound: 1 } as const
/** WM-39: academy ages, academy cap, eligibility age. */
export const WM39 = { from: 14, to: 15, max: 6, eligibleAge: 16 } as const
/** WM-40: a retired or discarded clone's DNA returns to the bank this many seasons later. */
export const WM40 = { seasons: 3 } as const
/** WM-17: band for the standard deviation of club strength s at matchday 1. */
export const WM17 = { min: 0.050, max: 0.100 } as const
/**
 * WM-18: formations, goalkeeper first, then each line left to right (DEC-86: the six of before first, then 16 more on the
 * same 15 slot types; three with the libero, LIB, last). The order is WM-24's tie order and WM-227's draw order; a formation
 * added later goes at the end.
 */
export const WM18 = {
  formations: {
    '4-4-2': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'LMF', 'CMF', 'CMF', 'RMF', 'CFW', 'CFW'],
    '4-3-3': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'CMF', 'CMF', 'LFW', 'CFW', 'RFW'],
    '4-2-3-1': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'CDM', 'LAM', 'CAM', 'RAM', 'CFW'],
    '4-1-2-1-2': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'CMF', 'CMF', 'CAM', 'CFW', 'CFW'],
    '3-5-2': ['GK', 'CDF', 'CDF', 'CDF', 'LMF', 'CDM', 'CMF', 'CMF', 'RMF', 'CFW', 'CFW'],
    '5-3-2': ['GK', 'LDF', 'CDF', 'CDF', 'CDF', 'RDF', 'CMF', 'CMF', 'CMF', 'CFW', 'CFW'],
    '4-4-1-1': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'LMF', 'CMF', 'CMF', 'RMF', 'CAM', 'CFW'],
    '4-1-4-1': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'LMF', 'CMF', 'CMF', 'RMF', 'CFW'],
    '4-5-1': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'LMF', 'CMF', 'CMF', 'CMF', 'RMF', 'CFW'],
    '4-3-1-2': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CMF', 'CMF', 'CMF', 'CAM', 'CFW', 'CFW'],
    '4-3-2-1': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'CMF', 'CMF', 'CAM', 'CAM', 'CFW'],
    '4-2-2-2': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'CDM', 'CAM', 'CAM', 'CFW', 'CFW'],
    '4-6-0': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'CMF', 'CMF', 'LAM', 'CAM', 'RAM'],
    '3-4-3': ['GK', 'CDF', 'CDF', 'CDF', 'LMF', 'CMF', 'CMF', 'RMF', 'LFW', 'CFW', 'RFW'],
    '3-4-2-1': ['GK', 'CDF', 'CDF', 'CDF', 'LMF', 'CMF', 'CMF', 'RMF', 'CAM', 'CAM', 'CFW'],
    '3-4-1-2': ['GK', 'CDF', 'CDF', 'CDF', 'LMF', 'CMF', 'CMF', 'RMF', 'CAM', 'CFW', 'CFW'],
    '3-3-1-3': ['GK', 'CDF', 'CDF', 'CDF', 'LMF', 'CDM', 'RMF', 'CAM', 'LFW', 'CFW', 'RFW'],
    '5-4-1': ['GK', 'LDF', 'CDF', 'CDF', 'CDF', 'RDF', 'LMF', 'CMF', 'CMF', 'RMF', 'CFW'],
    '2-3-5': ['GK', 'CDF', 'CDF', 'LMF', 'CMF', 'RMF', 'LFW', 'CFW', 'CFW', 'CFW', 'RFW'],
    '3-2-2-3': ['GK', 'CDF', 'CDF', 'CDF', 'CDM', 'CDM', 'CAM', 'CAM', 'LFW', 'CFW', 'RFW'],
    '2-3-2-3': ['GK', 'CDF', 'CDF', 'LMF', 'CDM', 'RMF', 'CMF', 'CMF', 'LFW', 'CFW', 'RFW'],
    '4-2-4': ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CMF', 'CMF', 'LFW', 'CFW', 'CFW', 'RFW'],
    '1-3-3-3': ['GK', 'LIB', 'LDF', 'CDF', 'RDF', 'CDM', 'CMF', 'CMF', 'LFW', 'CFW', 'RFW'],
    '1-3-3-1-2': ['GK', 'LIB', 'LDF', 'CDF', 'RDF', 'CMF', 'CMF', 'CMF', 'CAM', 'CFW', 'CFW'],
    '1-2-5-2': ['GK', 'LIB', 'CDF', 'CDF', 'LMF', 'CDM', 'CMF', 'CMF', 'RMF', 'CFW', 'CFW'],
  },
} as const
/** WM-23: O and Rs from the team phases. */
export const WM23 = { offence: { attack: 0.6, midfield: 0.4 }, resistance: { defence: 0.5, goalkeeping: 0.3, midfield: 0.2 } } as const
/** WM-24: a lineup holds 11 distinct eligible clones. */
export const WM24 = { size: 11 } as const
/** WM-25: base expected goals at equal strength and the strength exponent. */
export const WM25 = { home: 1.40, away: 1.12, exponent: 6, lineExp: 0.2 } as const
/** WM-26: home advantage, home over away expected goals at equal strength. */
export const WM26 = { ratio: 1.25 } as const
/** WM-27: shared goal count κ = shared × min(λ_home, λ_away). */
export const WM27 = { shared: 0.12 } as const
/** WM-28: scorer weight slotW × ((2 × finishing + offTheBall + heading) / divisor / scale)^power, × lane in the lane of the chance; own goals in percent. */
export const WM28 = {
  slotWeights: {
    GK: 0, LDF: 0.06, CDF: 0.08, RDF: 0.06, LDM: 0.12, CDM: 0.12, RDM: 0.12, LMF: 0.3, CMF: 0.25, RMF: 0.3,
    LAM: 0.75, CAM: 0.75, RAM: 0.75, LFW: 0.8, CFW: 0.85, RFW: 0.8, LIB: 0.1,
  },
  skill: { finishing: 2, offTheBall: 1, heading: 1 },
  divisor: 4,
  scale: 255,
  ownGoalPct: 3,
  lane: 1,
  power: 1,
} as const
/** WM-203: freshness (condition / 100 × in-match factor) to the power `choice` in WM-28's weight; `finish` × its ln against the defenders' on the logit. */
export const WM203 = { choice: 1.3, finish: 1.3 } as const
/** WM-30: training injury probability per eligible, uninjured squad clone per matchday before the multipliers. */
export const WM30 = { base: 0.0205 } as const
/** WM-31: ageMult = 1 + perYear × max(0, age − ageFrom); resistMult = clamp(1 − perZ × z(injuryResistance), min, max), z on the clones' scale. */
export const WM31 = { ageFrom: 28, perYear: 0.03, perZ: 0.25, min: 0.6, max: 1.4, irWeight: 2, robWeight: 1, sMean: 174.3, sSd: 30.6 } as const
/** WM-32: injury durations in matchdays, uniform within each range. */
export const WM32 = {
  durations: [
    { from: 1, to: 1, p: 0.35 }, { from: 2, to: 2, p: 0.20 }, { from: 3, to: 4, p: 0.20 },
    { from: 5, to: 8, p: 0.15 }, { from: 9, to: 20, p: 0.08 }, { from: 21, to: 38, p: 0.02 },
  ],
  mean: 4.2,
} as const
/** WM-33: an injured clone's counter drops by perMatchday after each matchday it misses and after each friendly day; by summer at rollover. */
export const WM33 = { perMatchday: 1, summer: 8 } as const
/** WM-34: double round robin; `half` matchdays per round robin. */
export const WM34 = { clubs: 20, matchdays: 38, matches: 380, half: 19 } as const
/** WM-35: league points per result. */
export const WM35 = { win: 3, draw: 1, loss: 0 } as const
/** WM-59: band for goals per match. */
export const WM59 = { min: 2.45, max: 3.30 } as const
/** WM-60: bands for the home-win, draw and away-win shares, in percent. */
export const WM60 = { homePct: { min: 39, max: 48 }, drawPct: { min: 21, max: 30 }, awayPct: { min: 26, max: 36 } } as const
/** WM-61: band for the 0-0 share, in percent. */
export const WM61 = { minPct: 4.0, maxPct: 10.0 } as const
/** WM-62: band for the champion's points. */
export const WM62 = { min: 81, max: 100 } as const
/** WM-63: band for the 20th-placed club's points. */
export const WM63 = { min: 12, max: 32 } as const
/** WM-64: band for the Spearman correlation of matchday-1 club strength and final points. */
export const WM64 = { min: 0.50, max: 0.90 } as const
/** WM-65: bands for matchdays lost and injuries per club-season, and for the share of injuries lasting longFrom matchdays or more, in percent. */
export const WM65 = { lost: { min: 100, max: 170 }, injuries: { min: 20, max: 35 }, longPct: { min: 15, max: 30 }, longFrom: 5 } as const
/** WM-66: no formation is the matchday-1 choice of more than maxPct percent of clubs. */
export const WM66 = { maxPct: 45 } as const
/** WM-50: share of the league's top draftScore clones held by the clubs holding most of them, in percent. */
export const WM50 = { top: 50, clubs: 3, sharePct: { min: 15, max: 40 } } as const
/** WM-67: thirty-season drift bands at matchday 1: league strength against season 1, mean age of eligible clones, eligible squad size (WM-41's range; 32). */
export const WM67 = { strength: { min: -0.10, max: 0.10 }, age: { min: 23.0, max: 27.0 }, squad: { min: 22, max: 32 } } as const
/**
 * WM-68: the live rating from events, from base, shown in half-steps within min–max (DEC-48); a sending-off at minute t takes
 * sentOff + early × (90 − t) / 90, and sentOff from 90' on (DEC-65).
 */
export const WM68 = {
  base: 6.0, duel: 0.07, chance: 0.10, shot: 0.03, onTarget: 0.10, goal: 0.80, assist: 0.35, save: 0.20, error: 0.30,
  sentOff: 1.0, early: 1.08, teamGoal: 0.05, conceded: 0.20, min: 3.0, max: 9.5,
} as const
/**
 * WM-69: experience per match = xp × minutes / minutes of a match, xp = clamp(base + perRatingPoint × (rating − ratingRef) + opponent × s_opp
 * + teammates × s_own + result × result, min, max); a tie settled on penalties adds `shootout` minutes (DEC-56).
 */
export const WM69 = { base: 1, perRatingPoint: 0.25, ratingRef: 6, opponent: 1.5, teammates: 1.5, result: 0.1, min: 0, max: 2, minutes: 90, shootout: 15 } as const
/** WM-70: baseline share by age (`to` inclusive); matchday score u = (xp − share) / matchdays, rates in units of `matchdays`. */
export const WM70 = {
  shares: [{ to: 17, share: 0.10 }, { to: 19, share: 0.25 }, { to: 21, share: 0.40 }],
  adultFrom: 22, adultShare: 0.50, matchdays: 19,
} as const
/** WM-71: growth rate per 19 matchdays by age (`to` inclusive), 0 from zeroFrom; growthYears clamped to −min…+max. */
export const WM71 = { rates: [{ to: 19, rate: 0.30 }, { to: 22, rate: 0.24 }, { to: 26, rate: 0.15 }], zeroFrom: 27, min: 3, max: 2 } as const
/** WM-72: decline delay from fromAge, perUnit × conversion × u when u > 0, at most max years. */
export const WM72 = { fromAge: 30, perUnit: 0.25, max: 2 } as const
/** WM-73: conversion = clamp(1 + sign(u) × perZ × z(G), min, max), z(G) as in WM-6. */
export const WM73 = { perZ: 0.3, min: 0.5, max: 1.5 } as const
/** WM-314: at a club with a manager, a clone aged 21 or less (WM-75) multiplies the matchday's growth by 1 + sign(u) × perZ × z_D, z_D the manager's developing (WM-226). */
export const WM314 = { perZ: 0.15 } as const
/**
 * WM-315: the weight of heritage. Where the starting budget (WM-46), the starting popularity (WM-104) and the seats (WM-105)
 * read a club's heritage, they read max(1, round(heritage × pct / 100)), 0 for 0, with one whole percentage `pct` for the world:
 * round(100 × reference / mean), `reference` legends a club with Liga Secunda (`secunda`) or without (`alone`), `mean` the mean
 * heritage of the clubs of `draws` worlds of the career's size drawn from stream('heritage-weight', 'world', i); from `keepFrom`
 * to `keepTo` it is 100.
 */
export const WM315 = { reference: { secunda: 28.8, alone: 47.8 }, draws: 20, keepFrom: 90, keepTo: 110 } as const
/** WM-75: AI lineup policy: rest below `rest`, bonus for clones up to youthMaxAge. */
export const WM75 = { rest: 70, youthMaxAge: 21, bonus: 6 } as const
/** WM-313: the user's lineup policies' numbers (slot-value points, condition points): turnover rests below `rest` and adds `fresh` × the share of league matchdays not started; youth adds `bonus` on top of the manager's youth bonus (WM-230) up to WM75.youthMaxAge. */
export const WM313 = { turnover: { rest: 88, fresh: 25 }, youth: { bonus: 18 } } as const
/** WM-76: bands for the starters' rating mean and standard deviation, and for the share of ratings of highFrom or more, in percent. */
export const WM76 = { mean: { min: 5.9, max: 6.3 }, sd: { min: 0.7, max: 1.2 }, highPct: { min: 2, max: 10 }, highFrom: 8.0 } as const
/** WM-78: body load from stamina, game management and age; in-match phase loss; pressing term. */
export const WM78 = {
  staminaRef: 165, staminaPer: 100, staminaMin: 0.5, staminaMax: 1.5,
  keeper: { load: 0.45, staminaRef: 137 },   // a keeper's role term and the keepers' stamina reference
  gmRef: 165, gmPer: 200, gmMin: 0.75, gmMax: 1.25, gm: ['gameManagement', 'decisions', 'positioning', 'anticipation'],
  ageFrom: 29, agePer: 0.10, drop: 0.02, maxDrop: 0.06, pressingPer: 0.15,
} as const
/** WM-79: condition 0–max; a starter loses load × L × kP; recovery rate × (max − condition) with the age and fitness terms; winter share. */
export const WM79 = {
  max: 100, load: 15, recovery: 0.54, ageFrom: 29, perYear: 0.09, floor: 0.4, fitPerZ: 0.2, fitMin: 0.7, fitMax: 1.3, winter: 0.5,
} as const
/** WM-80: condition below threshold lowers phase ratings; condition raises injury probability. */
export const WM80 = { threshold: 75, phase: 0.20, injury: 1.0 } as const
/** WM-77: outfield clones at `age`, regular from regularPct of the matchdays at fromAge–toAge, rare up to rarePct; gap band in percentage points. */
export const WM77 = { age: 23, fromAge: 18, toAge: 22, regularPct: 60, rarePct: 15, gapPts: { min: 6, max: 14 } } as const
/** WM-81: start share of matchday-1 starters from oldFrom against those aged prime, band in percent. */
export const WM81 = { oldFrom: 33, prime: { from: 24, to: 29 }, ratioPct: { min: 55, max: 85 } } as const
/** WM-82: matchday-1 starters at `age`: condition multiplier lost by starting every matchday against the WM-75 policy, band in percent. */
export const WM82 = { age: 34, costPct: { min: 2, max: 8 } } as const
/** WM-41: eligible squad size and role minimums; season 1 starts at season1. Max 32. */
export const WM41 = { min: 22, max: 32, roleMin: { P: 2, D: 6, M: 6, F: 4 }, season1: 25 } as const

// The economy. WM-43: money is stored in integer thousands of Cr (k), Cr 1,000 per k and 1,000 k per Cr 1.0M; units, not gameplay values.
export const CR_PER_K = 1000
export const K_PER_M = 1000
/** WM-43: the economy factor of DEC-89: revenues, budgets, cup money and values × 0.8 from the base figures (DEC-90), with WM-84's wages;
 * the league revenue factor: each division's media pot and ticket price × 0.76 in the 20-club fixture, 0.75 in a Liga Prima,
 * 0.73 in a Liga Secunda, so that with WM-309's commercial income its mean revenue stays at its level without that income. */
export const WM43 = { factor: 0.8, league: { fixture: 0.76, tier: [0.75, 0.73] } } as const
/** WM-46: a club's season-1 budget in Cr M = max(minM, ceil(stars² / starsDiv + heritage / heritageDiv + plusM) + e), heritageDiv and plusM by its division's tier (0 a Liga Prima, 1 a Liga Secunda), stars its WM-104 popularity in stars and e uniform in [−spread, spread] from stream(seed, 'start-budget', club). */
export const WM46 = { starsDiv: 3, tier: [{ heritageDiv: 2, plusM: 2 }, { heritageDiv: 3, plusM: 2 }], spread: 2, minM: 1 } as const
/** WM-130: by division tier (0 every Liga Prima, 1 every Liga Secunda), the media pot a season in Cr M and the ticket price in Cr. */
export const WM130 = { potM: [578.0, 353.6], price: [16, 11.2] } as const
/** WM-129: an entering club's budget, Cr M. */
export const WM129 = { enterM: 9.6 } as const
/**
 * WM-133: cup prize money in Cr M. Calix Victorum pays `entry`, `win` and `draw` per group match, `semi` for reaching the
 * semi-finals, `final` for reaching the final and `winner`; Calix Bellatorum pays `bellatorum` of each; a league cup pays
 * `leagueCup[r]` for winning a tie of round r (preliminary, last 32, last 16, quarter-final, semi-final, final).
 */
export const WM133 = { entry: 2.4, win: 0.4, draw: 0.16, semi: 1.2, final: 1.6, winner: 2.0, bellatorum: 0.5, leagueCup: [0.16, 0.24, 0.32, 0.48, 0.8, 1.2] } as const
/** WM-84: fairWage = max(minSeason, base × role × (slotValue / ref)^exp) / 38 k per matchday, slotValue in the main position, role WM-106's `line`; minSeason and base in k a season. */
export const WM84 = { minSeason: 100, base: 625, ref: 150, exp: 7 } as const
/** WM-85: season-1 contract lengths in seasons, uniform from the 'contract' stream: up to `young.toAge`, up to `prime.toAge`, then `old`. */
export const WM85 = { young: { toAge: 23, min: 3, max: 5 }, prime: { toAge: 29, min: 2, max: 4 }, old: { min: 1, max: 2 } } as const
/** WM-86: the youth agreement, k per matchday, until the end of the season in which the clone turns `toAge`. */
export const WM86 = { wage: 1, toAge: 18 } as const
/** WM-88: the release cost, `share` of the wages left; `perSeason` matchdays for each season left at the rollover. */
export const WM88 = { share: 0.5, perSeason: 38 } as const
/**
 * WM-96: demand = max(min, fairWage × clamp(1 + ambPerZ × z(ambition), lo, hi) × free × old) k per matchday, z(ambition) on the clones'
 * scale (the DNA mean and sd × the mean fidelity of WM-2); free = max(freeFloor, 1 − freePer × unsigned seasons) for a free agent;
 * old = max(oldFloor, 1 − oldPer × years past `oldAfter`), 1 up to that age;
 * the preferred length by age band, `preferOld` past the last.
 */
export const WM96 = {
  min: 3, ambPerZ: 0.15, lo: 0.8, hi: 1.25, ambMean: 176.0, ambSd: 35.6, freePer: 0.15, freeFloor: 0.7, oldAfter: 31, oldPer: 0.05, oldFloor: 0.3,
  prefer: [{ toAge: 25, years: 4 }, { toAge: 30, years: 3 }, { toAge: 32, years: 2 }], preferOld: 1,
} as const
// Windows and negotiations.
/**
 * WM-92: an AI club's open purchase and free-agent negotiations at most, renewals not counted;
 * the user's club's; a clone's open purchase bids and AI clubs' open free-agent talks at most.
 */
export const WM92 = { maxOpen: 3, maxOpenUser: 12, maxBids: 3 } as const
/**
 * WM-93: the AI seller answers an offer F with one uniform draw u, x = F / R (F / (`deadlineAcceptPct`% of R) on the
 * deadline day): a yes when u < pYes = 1 / (1 + exp(−ln(x / `yesMid`) / `yesSlope`)); the talks end when u < pYes + (1 − pYes) ×
 * pEnd, pEnd = `endMax` / (1 + exp(ln(x / `endMid`) / `endSlope`)); otherwise a counter at max(R, F + `counterPct`% of F), rounded up to the k.
 */
export const WM93 = { yesMid: 1.0, yesSlope: 0.3, endMax: 0.4, endMid: 0.6, endSlope: 0.2, counterPct: 10, deadlineAcceptPct: 90 } as const
/**
 * WM-94: R = M × place × money × age × buyer × window × unsettled × exp(`noise` × N(0,1)). Place: `starter` × (1 + `perLoss`
 * × loss) for a starter of the club's current auto-lineup, `cover` for a slot's bench cover, `stands` otherwise, an unlisted clone
 * among the club's `topCount` most valuable at least `top`; on the WM-95 transfer list `listedStarter`, `listedCover`,
 * `listedStands`. Money: `saleOrder` under an Accord sale order, `broke` below 0, `heavy` with WM-95's heavy wage bill. Age:
 * `ages` by the first band the clone is under, `aged` from the last. Buyer: `poorest` for a buyer in the poorest quarter of the
 * clubs by expected revenue, `richest` in the richest. Window: `deadlineWeek` in the window's last `weekDays` days, `winter` in the
 * winter window.
 */
export const WM94 = {
  starter: 1.3, perLoss: 0.02, cover: 1.0, stands: 0.95, top: 1.3, topCount: 3, listedStarter: 0.95, listedCover: 0.85, listedStands: 0.75,
  saleOrder: 0.6, broke: 0.75, heavy: 0.9, ages: [[21, 1.9], [25, 1.33], [29, 1.0]], aged: 0.75,
  poorest: 0.79, richest: 1.33, deadlineWeek: 1.13, weekDays: 7, winter: 0.95, unsettled: 0.85, noise: 0.38,
} as const
/**
 * WM-95: an AI club lists a starter paid above its starters' median wage while 38 × its wage bill exceeds WM-108's `wageShare`
 * of its expected revenue plus its free budget: the budget less the committed fees and a reserve of `reservePct`% of expected
 * revenue, 0 at least; below 0 every non-starter and every starter from `age`; otherwise a non-starter from `age` paid above
 * `overpaid` × its fair wage, unsettled, paid above the starters' median, or beyond its role's WM-15 quota, lowest draftScore first.
 * a bid for a clone marked Not for sale starts at the larger of `floorTimes` × his market value and his value + `floorPlusK`.
 * An AI club marks its `aiMarks` best clones aged `aiMarkAge` or less that it has no reason to sell.
 */
export const WM95 = { age: 30, overpaid: 1.2, reservePct: 10, floorTimes: 2, floorPlusK: 12_000, aiMarks: 2, aiMarkAge: 31 } as const
/**
 * WM-97: rw = demand × U(rwLo, rwHi) × floorFactor × length, its whole floor rounded down to the k and held at or above
 * `leastPct`% of the demand and WM-96's minimum; the clone walks away from an offer below `walkPct`% of the demand or after the
 * buyer's `offers`th; a clone aged `unsettledFrom` or more with z(ambition) above `ambZ` is unsettled with starts below `playPct`% of the matchdays of this
 * season and the last, and refuses each renewal talks with a chance linear in that share, `placeRefusal.most` with no start and `least` at `playPct`%; a youth agreement's first contract multiplies rw by `firstContract`. `floor`: floorFactor = 1 − cut / 100, cut =
 * min(`ageMax`, `agePct` × max(0, age − `ageFrom` + 1))% plus `starterPct`% for a starter of his club's current auto-lineup in a
 * renewal, or `reservePct`% for a reserve there aged `ageFrom` or more, the whole cut halved when z(ambition) > `ambitious`.
 * `long`: length is 1 + `lengthPct`% per season by which the offer is shorter than the preferred length; each season beyond it
 * takes `pct`% off, by the preferred length from 1 to 4, at most `max`%. `raise`: a
 * renewal asking more than the present wage `W` brings rw down by `share` × (rw − W), `lastSeason` when the contract ends this
 * season and `later` when it runs later, halved when z(ambition) > `ambZ`, and then the floor's limit is `walkPct`% in place of
 * `leastPct`%; a youth agreement has no present wage. `idle`: a clone's
 * idle factor clamp(1 − his starts share / `share`, 0, 1), the share over the matchdays played once `fromMatchday` are (19 in
 * the winter window), else the last season's over 38 when the season is later than 1, 0 for a free agent, a clone on loan or one
 * who joined this season; his place now counts × (1 − idle) and a negative level part × (1 − `level` × idle).
 */
export const WM97 = {
  rwLo: 0.85, rwHi: 0.95, lengthPct: 5, walkPct: 60, leastPct: 70, offers: 3, ambZ: 0.5, playPct: 30, unsettledFrom: 20, placeRefusal: { most: 0.9, least: 0.5 }, firstContract: 0.9, idle: { share: 0.3, level: 0.75, fromMatchday: 10 },
  // WM-97: a free agent answers no sooner than this many days after the first still-open signing with him opened
  hearsDays: 2,
  floor: { ageFrom: 30, agePct: 2, ageMax: 10, starterPct: 5, reservePct: 5, ambitious: 0.5 },
  long: { pct: { 1: 6, 2: 6, 3: 3, 4: 0 } as Readonly<Record<number, number>>, max: 12 },
  raise: { lastSeason: 0.25, later: 0.5 },
  // the clone's score of a move, S = place + level + wage + move + past + taste; he refuses below `refuseBelow`, and his
  // reservation wage moves × clamp(1 − `rwPer` × S, `rwMin`, `rwMax`). Place: `weight` × clamp(1 + z(ambition), 0, 2) × its age
  // weight × (his place at the buyer − his place now), a starter 2, a slot's bench cover 1, otherwise 0; level: `weight` × clamp(1 +
  // z, 0, 2) × its age weight × ((the buyer's popularity − his club's) / `levelPer` + (λ at the buyer − λ at his club) / `strengthPer`
  // + `division` × (his club's tier − the buyer's tier)), λ = ln O + ln Rs of the club's current lineup (0 for the λ part without one),
  // the level's age weight linear between `levelAge.at` and `levelAge.w`, flat outside; wage: its age weight × clamp(ln(demand /
  // wage), −`wageCap`, `wageCap`), + `free` for a free agent; move `move` (0 for a free agent); taste N(0, `tasteSeason`) per clone
  // and season + N(0, `tasteTalks`) per negotiation; `past` at a club his legend played for (WM-144). Place and wage age
  // weights: [up to `young`, from `old`] → [`youngW`, `oldW`], 1 between.
  weight: 0.5, levelPer: 51, strengthPer: 0.1, division: 1, wageCap: 1, free: 0.5, move: -0.25, past: 0.3, tasteSeason: 0.5, tasteTalks: 0.3, refuseBelow: -1, rwPer: 0.1, rwMin: 0.85, rwMax: 1.2,
  placeAge: { young: 23, old: 31, youngW: 1.3, oldW: 0.8 }, levelAge: { at: [21, 26, 35], w: [2.5, 1.25, 0] }, wageAge: { young: 23, old: 30, youngW: 0.7, oldW: 1.3 },
  // a club's view of the clone's score leaves out the ambition and the taste: their spread, `ambSd` on (place + level) and the
  // tastes', makes its chance that he joins
  ambSd: 0.7,
} as const
/** WM-98: a renewal that ended in a window is barred for `retryDays` days. */
export const WM98 = { retryDays: 3 } as const
/** WM-99: a fee is an integer of k from `fee.min` to `fee.max`, a wage one of k per matchday from `wage.min` to `wage.max`, a length 1–5 seasons. */
export const WM99 = { fee: { min: 1, max: 1000000 }, wage: { min: 3, max: 1000000 }, years: { min: 1, max: 5 } } as const
/** WM-100: a division's media pot, Cr M, in percent: equal shares and popularity shares in 38 instalments, the merit share on entering the summary. The shares are the mean of the five top leagues' published splits. */
export const WM100 = { potM: 476.0, equalPct: 53, popularityPct: 17, meritPct: 30, meritTop: 21, meritDivisor: 210 } as const
/** WM-101: attendance = min(capacity, perPopularity × popularity × form × appeal); Cr `price` a spectator. */
export const WM101 = { perPopularity: 196, formBase: 0.85, formPer: 0.1, formGames: 5, formStart: 1.5, appealBase: 0.9, appealPer: 0.2, appealScale: 255, price: 16 } as const   // popularity on 0–255
/** WM-102: running costs, percent of every revenue when received. */
export const WM102 = { pct: 30 } as const
/**
 * WM-104: popularity, an integer 0–255. Start P₀ = clamp(round(base + perSqrt × √heritage), min, startMax).
 * After each league or cup match, a friendly excepted, each club gains a step in thousandths, round(1000 × perMatch × (points − xp)),
 * xp = 3 × p(win) + p(draw) from WM-27's odds (Poisson to `poissonMax` goals, shared count WM27.shared × min λ, normalised) at
 * λ_home = WM25.home × e^(slope × (sHome − sAway)) and λ_away = WM25.away × e^(slope × (sAway − sHome)), both `neutralBase` at a
 * neutral venue. The matchday's steps add in popularityDue and move the club once at its close: t = rest + steps, popularity gains
 * ⌊t / 1000⌋ within min–max and rest becomes t − 1000 × ⌊t / 1000⌋. At the summary each division's champion gains `title` and its
 * 2nd and 3rd `podium`, a league cup's winner `cup` and its finalist `cupFinalist`, a continental cup's winner `continental` and its
 * finalist `continentalFinalist`; there is no season-end step and no pull back.
 */
export const WM104 = {
  base: 51, perSqrt: 15.3, min: 26, startMax: 230, max: 255,
  perMatch: 0.8, slope: 2.8, neutralBase: 1.26, poissonMax: 12,
  title: 10, podium: 5, cup: 5, cupFinalist: 2.5, continental: 10, continentalFinalist: 5,
} as const   // 0–255, an integer
/** WM-105: capacity = perSqrt × √heritage seats, rounded to the nearest `round`. */
export const WM105 = { perSqrt: 5500, round: 100 } as const
/**
 * WM-106: V* = min(max, max(min, base × (draftScore / ref)^exp × role × ageMult × form × contract × injury × pop)) k: ageMult 1.00 up to `ageTo`, the table,
 * `ageFloor` from `ageFrom`; form = clamp(1 + per × (r − mean), lo, hi) with r = (ratings this and last season + mean × prior) /
 * (starts + prior); contract by seasons left 1, 2, 3 or more (free agents as 3). `exp` 7.25 and the Cr 99.9M ceiling `max`.
 * injury = max(`lo`, 1 − `per` × matchdays still to miss). role is `line` at the line of the main position (slotLine): GK, DF, DM, MF, AM, FW; WM-84 reads it too.
 */
export const WM106 = {
  min: 80, max: 99900, base: 4000, ref: 150, exp: 7.25, ageTo: 27, age: { 28: 0.90, 29: 0.80, 30: 0.65, 31: 0.50, 32: 0.40, 33: 0.30 }, ageFrom: 34, ageFloor: 0.20,
  form: { mean: 6.1, prior: 10, per: 0.15, lo: 0.85, hi: 1.15 }, contract: [0.70, 0.85, 1.00],
  line: [0.70, 0.80, 0.90, 0.90, 0.90, 1],
  injury: { per: 0.008, lo: 0.70 },
} as const
/** WM-107: ln M ← ln M + theta × (ln V* − ln M) + sigma × N(0,1), rounded to the k, at least `min` and at most WM-106's `max`. */
export const WM107 = { theta: 0.1, sigma: 0.04, min: 8 } as const
/**
 * WM-108: season-1 expected revenue = the WM-100 equal, popularity and mid-table merit shares + `homeMatches` × the WM-101 ticket revenue at
 * form 1.0 and the division's mean popularity as visitor; reserve `reservePct` of it; annual wage room = wageShare × expected revenue +
 * fromBudget × max(0, budget − reserve) − 38 × wage bill; an AI club's fee limit = feeShare × max(0, budget − reserve); the room
 * for a free agent's wage adds savedFee × the fee limit, as he costs no fee.
 * with `nextBill`, the wage bill of a purchase agreed on a matchday after the winter window, which moves in the next summer
 * window (WM-245), is the next season's: a contract that ends with this season and was not renewed leaves it, a renewed one counts
 * at its new wage, and the club's clones with a pending transfer out leave it.
 */
export const WM108 = { homeMatches: 19, reservePct: 10, wageShare: 0.68, fromBudget: 0.15, feeShare: 0.6, savedFee: 0.5, nextBill: true } as const
/**
 * WM-109: an AI club opens at most one negotiation a day while it holds fewer than WM-92's open ones and fewer than WM-41's
 * maximum with its pending signings; an upgrade looks at its `weakest` weakest starters and needs a
 * slot-value gain of at least `gainMin`; need (4) bids for a listed clone, and on the deadline day it opens up to
 * `deadlineOpenings` more. Between the windows a club opens at most one purchase on matchday m when (m + its id) is a
 * multiple of `matchdayEvery`, for needs (3) and (4) only; the user's clones are candidates on matchday m only when the draw of
 * stream(seed, 'user-bids', season, m) is below 1 / `userBidEvery`. Measured: every 20
 * matchdays a club is the most matchday talk that keeps WM-118's window bands on the 10-season measure (every 16, 12 and 4 put
 * the deadline day below 20% of a later season's window deals, and every 4 put purchases per club above 7 in seasons 2 and 3);
 * `userBidEvery` 4 gives 0.11 bids for the user's clones a matchday with his squad above 22, under WM-118's 0.25. Need (4)
 * takes a clone on the user's list wherever his slot value beats a lineup slot's bench cover by more than `listedGainOver`,
 * whether or not he would start there, so a clone the user lists draws a bid from a club he would start or cover for.
 * the deadline day runs up to `deadlineWaves` waves of openings and fast rounds (WM-91), so a club whose deadline talks
 * ended opens again that day; with one wave the deadline day held 18.0% of the window deals of seasons 2–10 on WM-118's measure,
 * with 3 it holds 22.8%.
 * a club whose talks for an upgrade, opened on its matchday turn, ended with
 * no deal takes its turn again on the matchdays after, until it opens one, once a turn, when a draw of stream(seed,
 * 'matchday-again', the talks' id) is below `matchdayAgain`; a club joins another club's talks for a listed clone for an upgrade
 * only for a target `joinLead` points ahead of the best candidate in no talks (the lead kept for bench cover is `gainMin`).
 * The join chances end about half of the matchday upgrade talks, and the seller's no ends many deadline-day bench bids; on WM-118's
 * measure season 1's deadline day held 7.3–8.3% of its window deals and the pre-agreements fell under 60 in some seasons.
 * in needs (3) and (4) a club stronger than the clone's club (λ = ln O + ln Rs of the current lineups) reads his gain with an
 * age term `points(age) × clamp((λ buyer − λ owner) / per, 0, 1)`: `buyAge.points` at `buyAge.at`, linear between the ages and
 * flat outside; a free agent, a buyer no stronger than his club and either club without a lineup read 0. The term tests and orders
 * the gain (the gain minimum, `listedGainOver` and the join leads); the gain passed to WM-110's bid limit and to `reaches` stays
 * the gain on the pitch, and needs (0), (1), (2), (5) and the borrower's own loanees do not read it. Measured on 2026-12-23,
 * 10 seasons of seeds 104 and 101: paid summer moves to a club of higher λ at 20–22, 25–27 and 34–36 went from 64%, 50% and 39%
 * with the points at 0 to 70%, 52% and 23%; points above 0 at 21 gave 74–77%. With the points falling from 26 instead of 30 the
 * shares were 73%, 54% and 23%, and seed 1's purchases and pre-contract arrivals fell to 3.88 a club in one season (WM-118: 4).
 */
export const WM109 = {
  weakest: 2, gainMin: 8, deadlineOpenings: 2, deadlineWaves: 3, matchdayEvery: 20, userBidEvery: 4, listedGainOver: 0,
  matchdayAgain: 0.6, joinLead: 12,
  // the chance that a candidate joins (WM-97, from what the club sees) a club needs to open talks: a need, an upgrade, a bench clone
  // need (5), a bargain
  joinBar: { need: 0.2, upgrade: 0.35, bench: 0.5, bargain: 0.35 },
  // the age term of needs (3) and (4), in slot-value points, at the ages 21, 30 and 35, per λ gap unit
  buyAge: { at: [21, 30, 35], points: [0, 0, -45], per: 0.05 },
} as const
/**
 * WM-110: W = min(V* × (1 + `gainPremium` × gain) × WM-94's age, buyer and window factors × view, WM-108's fee limit), view =
 * exp(`view` × N(0,1)) drawn once per window (or matchday), buyer and clone; first offer min(W, `firstOffer` × the club's estimate
 * of R × view); the buyer accepts a
 * counter at or below W on the deadline day, from its `acceptFrom`th offer or when the gap is at most `closePct`% of the counter;
 * the first wage offer is `firstWage` × demand at the preferred length.
 */
export const WM110 = { gainPremium: 0.02, firstOffer: 0.9, view: 0.45, acceptFrom: 3, closePct: 10, firstWage: 0.9 } as const
/** WM-111: an AI club renews a starter, a clone aged `youngAge` or less at or above its squad's median draftScore, or a role need. */
export const WM111 = { youngAge: 23 } as const
/**
 * WM-147: the range of shirt numbers, the first number after the classic ones (`rest`), and the numbers of a
 * starting eleven at a club's first assignment: slots served in this order, each taking the first number of its list still free.
 */
export const WM147 = {
  min: 1,
  max: 99,
  rest: 12,
  classic: {
    GK: [1], RDF: [2], LDF: [3], CDF: [4, 5, 6], LIB: [5, 6], CDM: [6, 8], RMF: [2, 7], LMF: [3, 11],
    RFW: [7], LFW: [11], RAM: [7], LAM: [11], CAM: [10], CFW: [9, 10, 11], CMF: [8, 6, 10, 7, 11],
  },
} as const
/**
 * WM-124: the pack countries of Mare Nostrum, Oceanus and Septentrio, by league; every other country belongs to Novus Orbis,
 * the last of the leagues.
 */
export const WM124 = {
  leagues: 4,
  areas: [
    ['ITA', 'ESP', 'POR', 'AND', 'SMR', 'GIB', 'GRE', 'CYP', 'MLT', 'TUR', 'BUL', 'ROU', 'SRB', 'CRO', 'BIH', 'MNE', 'MKD', 'ALB', 'KVX', 'SLO', 'ISR', 'LBN', 'SYR', 'JOR', 'PLE', 'EGY', 'LBY', 'TUN', 'ALG', 'MAR'],
    ['ENG', 'SCO', 'WAL', 'NIR', 'IRL', 'FRA', 'MON', 'BEL', 'NED', 'LUX'],
    ['GER', 'AUT', 'SUI', 'LIE', 'SWE', 'NOR', 'DEN', 'FIN', 'ISL', 'FRO', 'POL', 'CZE', 'SVK', 'HUN', 'RUS', 'UKR', 'BLR', 'MDA', 'LTU', 'LAT', 'EST', 'GEO', 'ARM', 'AZE', 'KAZ'],
  ],
} as const
/** WM-125: clubs each league draws from its area, and the clubs of a division; the Liga Prima takes those with the most heritage. */
export const WM125 = { clubs: 40, division: 20 } as const
/** WM-126 (DEC-64): the first `tieredRounds` rounds of the draft put every Liga Prima club before every Liga Secunda club. */
export const WM126 = { tieredRounds: 7 } as const
/** WM-127: clubs promoted from each Liga Secunda and relegated from each Liga Prima at every rollover. */
export const WM127 = { moves: 3 } as const
/** WM-128: clubs that leave each league at every rollover, the Liga Secunda's last, and as many enter. */
export const WM128 = { exits: 3 } as const
/** WM-134, WM-135: the job offers a user without a club receives at a sacking and at each window's opening. */
export const WM134 = { offers: 3 } as const
/** WM-136: the league matchdays a cup date follows: the league cups' six rounds, the continental groups' six dates, semi-finals and final. */
export const WM136 = { leagueCup: [2, 6, 11, 17, 24, 38], groups: [3, 5, 8, 10, 13, 15], semiFinals: 28, final: 39 } as const
/** WM-137: the DNA free of each role, no living clone and not cooling, at least minPct % of the role's legends. */
export const WM137 = { minPct: 5 } as const
/**
 * WM-138: every Liga Secunda's season-1 bands, as means over the seeds: goals per match, home wins, draws, away wins and 0-0 in percent,
 * champion and 20th-place points, the Spearman correlation of matchday-1 strength and points; WM-65 and WM-66 hold as in a Liga Prima.
 * The draws' floor is DEC-74's.
 */
export const WM138 = {
  goals: { min: 2.30, max: 3.30 }, homePct: { min: 38, max: 48 }, drawPct: { min: 20.2, max: 35 }, awayPct: { min: 24, max: 36 }, nilPct: { min: 4, max: 12 },
  champion: { min: 65, max: 100 }, last: { min: 12, max: 40 }, spearman: { min: 0.50, max: 0.90 },
} as const
/**
 * WM-139: over the world's long runs, seasons 2–30 pooled: the promoted clubs relegated after their first Liga Prima season in percent
 * and their mean place in it; the entering clubs that leave the world after their first season, at most `leavingPct` %. The floor of
 * the promoted clubs relegated from 25 to 20 with the pre-contracts.
 */
export const WM139 = { relegatedPct: { min: 20, max: 60 }, place: { min: 12, max: 17.5 }, leavingPct: 50 } as const
/** WM-140: the Liga Secunda's share of cross-division league-cup ties won, and the most titles of one league in a continental cup, in percent. */
export const WM140 = { secundaPct: { min: 15, max: 40 }, titlePct: 60 } as const
/** WM-141: the share of match dates the continental-cup clubs' matchday-1 starters aged prime start, in percent. */
export const WM141 = { prime: { from: 24, to: 29 }, startPct: { min: 60, max: 90 } } as const
/** WM-142: every season mean of the Liga Secunda's wages / revenue in percent, and of the median Liga Prima club's revenue over the median Liga Secunda club's. */
export const WM142 = { wagePct: { min: 50, max: 100 }, revenueRatio: { min: 1.5, max: 4.0 } } as const
/**
 * WM-143 (DEC-28): from season 2, the share of the world's purchases with an AI club on both sides in percent, its floor DEC-73's, and the
 * popularity sd of a division's clubs at season end, `sd[0]` a Liga Prima's and `sd[1]` a Liga Secunda's.
 */
export const WM143 = { aiPct: { min: 97.1, max: 99.4 }, sd: [{ min: 16.32, max: 63.75 }, { min: 11.73, max: 63.75 }], fromSeason: 2 } as const
/** WM-144: each club's places for its ex-players at New Career, per role, taken one a turn over `rounds` snake rounds. */
export const WM144 = { places: { P: 2, D: 6, M: 6, F: 4 }, rounds: 18 } as const
/** WM-150: violations of the identity band allowed in a run. */
export const WM150 = { violations: 0 } as const
/** WM-91: window days; the last day of each window is the deadline day; the winter window follows matchday 19; each side's answers in one negotiation on the deadline day. */
export const WM91 = { summer: 21, winter: 10, winterAfterMatchday: 19, deadlineAnswers: 3 } as const
/** WM-214: the summer window days of every club's 4 friendlies. */
export const WM214 = { days: [5, 9, 13, 17] } as const
/** WM-53: slider levels, five sliders (passing style); the neutral level changes nothing. */
export const WM53 = { min: 1, max: 5, neutral: 3 } as const
/**
 * WM-54: squad fit per slider, (squad mean − league mean) / scale clamped to ±1, over the starters `who` selects and the mean of
 * their `attrs` (current values); width with no wide starter takes `noWide`. League means from every club's matchday-1 auto-lineup.
 */
export const WM54 = {
  scale: 25, noWide: -1,
  tempo: { who: 'outfield', attrs: ['stamina', 'thinkingSpeed', 'shortPassing'] },
  width: { who: 'wide', attrs: ['crossing', 'pace', 'acceleration'] },
  pressing: { who: 'outfield', attrs: ['stamina', 'workRate', 'aggression'] },
  lineHeight: { who: 'defence', attrs: ['pace', 'acceleration', 'anticipation'] },
} as const
/**
 * WM-55: per slider step d, own expected goals × (1 + a·d + b·d·fit), the opponent's × (1 + a·d − c·d·fit); the own clones' injury
 * probability × (1 + k·max(0, d)). Pressing acts once, through the chain (WM-206, WM-208 and `lost`, the other side's probability of
 * losing a contest by the pressing step 1…5) and its load (WM-78), never through expected goals.
 */
export const WM55 = {
  tempo: { a: 0.05, b: 0.03, c: 0, k: 0.03 },
  width: { a: 0.02, b: 0.05, c: 0, k: 0 },
  pressing: { a: 0, b: 0, c: 0, k: 0, lost: [0.956, 0.982, 1, 1.015, 1.042] },
  lineHeight: { a: 0.03, b: 0, c: 0.05, k: 0 },
} as const
/** WM-57: an AI club's step per slider, clamp(round(per × fit), −max, max), halves away from zero; passing style at neutral. */
export const WM57 = { per: 1.5, max: 2 } as const
/** WM-58: for each slider and value against neutral, points per game within ±ppg; no value the best for more than `maxPct`% of clubs. */
export const WM58 = { ppg: 0.15, maxPct: 60 } as const
/** WM-164: placing clones per opponent gains min…max points a season; no formation, the one played included, the best for more than maxPct% of clubs. */
export const WM164 = { min: 6, max: 10, maxPct: 60 } as const
/** WM-165: the lowest-rated outfield starter at minute 60 is on a bad day (ε below `bad` × its spread) in min–max % of cases. */
export const WM165 = { minute: 60, bad: -0.5, min: 40, max: 70 } as const
/** WM-166: replacing that clone at minute 60 with an equal one gains min–max points a match, more than replacing a random outfield starter. */
export const WM166 = { minute: 60, min: 0.01, max: 0.15 } as const

// ── the match chain (WM-151…WM-186, DEC-26, DEC-41, DEC-45…DEC-49). Per-line tables run DF, DM, MF, AM, FW.
/** WM-151: 15 zones, then the goalkeeper; a zone the formation leaves empty costs `cover` log units per step to its cover. */
export const WM151 = { zones: 15, cover: 0.06 } as const
/** WM-152: keep per line DF…FW; p = σ(logit(keep) + gradient × d), d = pair × pair term + team × team term + live ± edge; gradient 12.75 → 11.75 on DEC-64's squads, 11.75 → 11 with WM-232's matchup term, 11 → 13 for the restored attributes. */
export const WM152 = { keep: [0.574, 0.610, 0.624, 0.623, 0.625], gradient: 13, pair: 0.15, team: 0.85, edge: 0.0225 } as const
/** WM-153: actions a minute. */
export const WM153 = { actions: 3 } as const
/** WM-154: lane weight laneMove × exp(lean × adv), recomputed at `minutes`; beat against the mean of the front zones. */
export const WM154 = { lean: 12, minutes: [1, 16, 31, 46, 61, 76, 91, 106], front: 6 } as const
/** WM-232: in a contest of the AM or FW line, the side with the ball adds size × (its lean gain − the other's) to WM-152's d; size 2 → 2.5 for the restored attributes (WM-164); 0 gives the engine without the matchup term with WM-152's gradient at 11.75 and WM-175's kScale at 1.76. */
export const WM232 = { size: 3.5 } as const
/** WM-155: chance probability and goal constant by slot of the zone, `c` 0.05 higher on DEC-64's squads, 0.065 higher again for WM-163's goals, 0.025 lower for the outfield goalkeeping at 0.5, 0.01 lower for the pack and 0.07 higher for the keepers, fresher under WM-78's keeper term (DEC-142), and on the FW line 0.25 lower for the one-on-ones and breaks (DEC-130, DEC-134); beat weight; on-target share of misses; the keeper term with nobody in goal. */
export const WM155 = {
  chance: { CFW: 0.60, LFW: 0.47, RFW: 0.47, CAM: 0.37, LAM: 0.134, RAM: 0.134 },
  c: { CFW: -1.45, LFW: -2.15, RFW: -2.15, CAM: -2.40, LAM: -2.90, RAM: -2.90 },
  beat: 2.5, onTarget: 0.28, noKeeper: -1.5, flair: 0.5,
} as const
/** WM-156: tempo exp(tempo × N(0,1)); 1 + trail × min(maxBehind, goals behind); clock by quarter of an hour, then the added minutes of each half. */
export const WM156 = { tempo: 0.04, trail: 0.05, maxBehind: 2, det: 5, detMin: 0.4, detMax: 1.6, clock: [0.66, 0.86, 0.80, 1.00, 1.12, 1.14], added: [1.08, 1.40] } as const
/**
 * WM-157: kick-off minutes (home, away, home, away) from CMF; extra time to `extraTo` at clock `extraClock`; no home edge at a neutral
 * venue; the kick-off's first action draws its long-range chance × `first`.
 */
export const WM157 = { kickOffs: [1, 46, 91, 106], zone: 'CMF', extraTo: 120, extraClock: 1, first: 0.066 } as const
/** WM-158: ε = N(0,1) × sd × clamp(1 − perZ × z(consistency), min, max); day = form + ε (+ big × z(bigGameTemperament)); form = keep × (form + carry × ε); z on the clones' scale. */
export const WM158 = {
  sd: 0.07, perZ: 0.3, min: 0.5, max: 1.5, big: 0.02, keep: 0.8, carry: 0.5,
  consistency: { mean: 181.2, sd: 32.2 }, bigGame: { mean: 176.9, sd: 34.5 },
} as const
/** WM-159: condition and the in-match factor fall by the minute over a match of `minutes`. */
export const WM159 = { minutes: 90 } as const
/** WM-160: the ratings a stop shows the mean of. */
export const WM160 = { lastRatings: 5 } as const
/** WM-161: substitutions a match. */
export const WM161 = { max: 3 } as const
/** WM-162: AI substitutions from minute `from`, every `every`, at a rounded rating ≤ rating or condition < condition, slot value ≥ minValuePct %; a defender's rating counts `defender` higher. */
export const WM162 = { from: 65, earliest: 60, every: 5, rating: 6.5, condition: 85, minValuePct: 55, defender: 1.5 } as const
/** WM-163: chain reference band: goals within ±goals of λ, results within ±resultPts points of the WM-27 odds, slope within min–max. */
export const WM163 = { goals: 0.15, resultPts: 2.5, slope: { min: 0.90, max: 1.10 } } as const
/**
 * WM-167: match shape band; the possession sd's ceiling leaves room for the AI's sliders (DEC-75).
 */
export const WM167 = {
  shots: { min: 22, max: 29 }, conversionPct: { min: 9, max: 13 }, onTargetPct: { min: 32, max: 40 }, possessionSdPts: { min: 5, max: 10.5 },
  quarterPct: [12.3, 15.3, 15.8, 16.7, 17.3, 22.6], quarterPts: 2.5,
} as const
/** WM-168: fouls a / keep and b / (1 − keep) per line × scale × foulMult, × hold once booked; the pack statistics of the four attributes, z on the clones' scale. */
export const WM168 = {
  scale: 1.475,
  a: [0.0192, 0.0627, 0.0874, 0.0880, 0.0414], b: [0.0096, 0.0232, 0.0378, 0.0513, 0.0604],
  foul: { per: 0.25, min: 0.6, max: 1.4, aggression: { mean: 169.4, sd: 34.4 }, sportsmanship: { mean: 170.3, sd: 32.1 } },
  hold: { mean: 0.27, per: 0.25, min: 0.6, max: 1.4, stability: { mean: 174.8, sd: 34.1 }, tacticalDiscipline: { mean: 182.5, sd: 35.4 } },
} as const
/** WM-169: cards per foul, each × foulMult; a side with n more clones on the pitch draws each chance as 1 + manDown × n tries, 1 − (1 − p)^(1 + manDown × n) (DEC-65). */
export const WM169 = { yellow: 0.153, booked: 0.067, red: 0.0034, manDown: 1.2 } as const
/**
 * WM-170: free kicks in the AM and FW lines; the direct shot's constant; of its shots not scored, the wall's share and the saved
 * share; after the wall, the shares of the attackers' ball, a corner, the attackers' throw-in and the defenders' ball.
 */
export const WM170 = {
  am: { shot: 0.071, cross: 0.436 }, fw: { shot: 0.288, cross: 0.639 }, c: -3.27, wall: 0.355, saved: 0.273, after: [0.472, 0.220, 0.081, 0.210],
} as const
/** WM-171: penalty per foul in a FW zone, CFW or wide, × scale (0.77, DEC-144, × 0.9125 for the goalkeeper fouls); the goal constant. */
export const WM171 = { cfw: 0.341, wide: 0.068, scale: 0.703, c: 0.685 } as const
/** WM-172: deliveries, corner then crossed free kick; header weights by class (WM-210) on (heading / 255)², a goalkeeper weighing 0. */
export const WM172 = {
  chance: [0.208, 0.173], header: [0.495, 0.526], conv: [0.092, 0.108], keep: [0.534, 0.454], role: { CB: 1.40, FB: 0.27, MF: 0.75, FW: 1.02 }, scale: 255,
  bravery: 0.5,
} as const
/**
 * WM-173: when no list applies, a set piece's taker is drawn by class at Wyscout's shares (WM-210, the classes on the pitch, the
 * goalkeeper left out), then the clone of that class highest on the kind's attribute.
 * The user's auto-pick ranks his outfield starters by the attribute plus the offset of their class.
 */
export const WM173 = {
  list: 3,   // up to 3 clones per list
  attr: { penalty: 'composure', corner: 'crossing', freeKickShot: 'longShots', freeKickCross: 'crossing' },
  share: {
    penalty: { CB: 1.3, FB: 2.8, MF: 27.9, FW: 68.0 }, corner: { CB: 0.5, FB: 11.0, MF: 68.5, FW: 19.3 },
    freeKickShot: { CB: 4.5, FB: 10.4, MF: 54.0, FW: 31.2 }, freeKickCross: { CB: 1.7, FB: 14.1, MF: 69.9, FW: 13.8 },
  },
  // the auto-pick's class offsets, in the attribute's units (0–255), added to a starter's value of the list's attribute;
  // fitted so that the first clones of the lists over the four-league world's matchday-1 lineups follow `share`
  offset: {
    penalty: { CB: -58, FB: -40, MF: -29, FW: 0 }, freeKickShot: { CB: 27, FB: 30, MF: 0, FW: 4 }, corner: { CB: -43, FB: -18, MF: 0, FW: -5 },
  },
} as const
/**
 * WM-174: throw-ins t₁ / keep and t₂ / (1 − keep) per line × scale; on a lost contest the rate also takes the factor of the
 * contest's lane; the thrower's class at Wyscout's shares in the throwing side's own, middle and attacking third (WM-210);
 * the throw-in rates take WM-152's shared balance half at weight `shared` and the league level `level` for the rest (`shared` 1 gives main's rates back).
 */
export const WM174 = {
  scale: 0.79, t1: [0.0352, 0.0378, 0.0331, 0.0364, 0.0259], t2: [0.2071, 0.1337, 0.1019, 0.0934, 0.0575],
  centre: [0.809, 0.410, 0.362, 0.244, 0.136], wide: [1.089, 1.253, 1.493, 1.304, 1.298], shared: 0, level: -0.0200,
  taker: [{ CB: 14.1, FB: 72.1, MF: 9.1, FW: 1.2 }, { CB: 11.9, FB: 70.5, MF: 11.7, FW: 2.3 }, { CB: 8.6, FB: 66.4, MF: 16.7, FW: 6.2 }],
} as const
/** WM-175: corners and goal kicks per line with their scales (kScale 1.76 → 1.74 for the restored attributes); after a miss, a corner, else a goal kick share of the goalkeeper state. */
export const WM175 = {
  kScale: 1.74, gScale: 1.52,
  k1: [0.0003, 0.0015, 0.0036, 0.0094, 0.0173], k2: [0.0916, 0.0021, 0.0001, 0, 0.0002], g: [0.0010, 0.0070, 0.0180, 0.0369, 0.0729],
  missCorner: 0.098, goalKick: 0.614,
} as const
/** WM-176: offsides o / (1 − keep) per line × scale; the free kick's line DF, DM, MF; the class of the clone caught at Wyscout's shares (WM-210). */
export const WM176 = { scale: 1.78, o: [0.0057, 0.0109, 0.0163, 0.0233, 0.0171], line: [0.60, 0.36, 0.04], caught: { CB: 4.8, FB: 6.6, MF: 22.2, FW: 66.0 } } as const
/** WM-177: long shots from MF zones; weights by class (WM-210: a defender's D weight for both its classes) on (longShots / 255)², × lane in the lane of the chance. */
export const WM177 = { p: 0.42, c: -3.72, onTarget: 0.24, role: { CB: 0.47, FB: 0.47, MF: 1, FW: 0.72 }, scale: 255, lane: 1.5 } as const
/** WM-178: non-contact per minute noContact × base / minutes × ageMult and condition (no resistMult, refitted); q per contest and r per foul × resistMult. */
export const WM178 = { noContact: 0.28, base: 0.025, minutes: 90, q: 0.00067, r: 0.0061, flex: { perZ: 0.15, min: 0.7, max: 1.3, mean: 163.6, sd: 33.8 } } as const
/** WM-179: a sending-off suspends for `ban`; the league's `league`-th yellow and a cup's `cup`-th do too. */
export const WM179 = { ban: 1, league: 4, cup: 2 } as const
/** WM-180: substitutes on the bench. */
export const WM180 = { bench: 7 } as const
/** WM-181: added time round(b + sub × s + card × k + injury × i + goal × g) per half. */
export const WM181 = { b: [0.10, 0.16], sub: 0.41, card: 0.19, injury: 1.0, goal: 0.5 } as const
/** WM-182: scorer band, in percent of goals. */
export const WM182 = { defendersPct: 11.2, defendersPts: 2.5, ownPct: 3.2, ownPts: 1 } as const
/** WM-183: restart band: counts per match within ±countPct %, mean added time per half within ±addedMinutes. */
export const WM183 = {
  counts: { fouls: 26.3, firstYellows: 3.83, sendingsOff: 0.175, freeKicks: 29.1, penalties: 0.30, corners: 9.95, throwIns: 25, goalKicks: 16.4, offsides: 4.22, headedShots: 3.60 },
  countPct: 10, added: [1.34, 3.72], addedMinutes: 0.3,
} as const
/** WM-184: share of the chances in a wide AM or FW zone that are a cross ending in a header; a header in LFW or RFW keeps WM-155's base `c` by adding `lift`. */
export const WM184 = { header: 0.218, lift: 0.06 } as const
/** WM-185: a club signs free agents until this many clones are available for the match. */
export const WM185 = { available: 11 } as const
/** WM-186: the share of the misses off target, the top of the off-target range of a shot's draw, that hit the post or the bar; the band a match. */
export const WM186 = { share: 0.033, perMatch: { min: 0.45, max: 0.75 } } as const
/**
 * WM-197: what follows a shot off the woodwork, the shares of one draw in this order: the shooting side strikes the
 * rebound at once, it has the ball in its FW zone, the defending side has it in its DF line, its keeper gathers it; in the
 * shooting side's FW zone, a throw-in to the defending side and to the shooting side, the shooting side offside, a foul by the
 * shooting side and by the defending side; a whistle, the defending side's goalkeeper state; a goal kick, a corner. The lanes of
 * the FW zone and of the DF line; the rebound's goal constant and the on-target share of its misses; the band of the balls
 * back in play over the woodwork, pooled. `tilt`: on the logit of the shooting side's share of the balls back in play, the
 * factor of its clones' reach against the defending side's (ln of reactions + anticipation over the mean, by lane), and on
 * the logit of the keeper's share of the rest, the factor of his ln(reactions / mean); each input's mean over the league's
 * woodwork, subtracted so the league's shares stay these. The factors give the terms an sd of 0.20 and 0.10 over the woodwork
 * of the 100 harness seasons, the size the balls after a save give.
 */
export const WM197 = {
  shares: [0.131, 0.133, 0.337, 0.052, 0.020, 0.003, 0.020, 0.017, 0.003, 0.005, 0.269, 0.010],
  attackLanes: [0.22, 0.56, 0.22], defendLanes: [0.156, 0.688, 0.156],
  conv: 0.254, onTarget: 0.287, inPlay: { min: 0.60, max: 0.70 }, tilt: { side: 0.94, sideMean: 0.090, keeper: 0.55, keeperMean: -0.035 },
} as const
/** WM-198: the side in control gains score × its goals behind, at most `max` either way, in WM-152's contest. */
export const WM198 = { score: 0.035, max: 2 } as const
/** WM-199: the side ahead's chance of WM-155 × (1 − lead × min(max, goals ahead)); DEC-133: lead from 0.3 to 0.17, back to 0.3 (DEC-134); DEC-149: max from 2 to 1, two goals or more cut as one. */
export const WM199 = { lead: 0.3, max: 1 } as const
/** WM-300: a side's mentality step d = level − 3 moves its chances, headers and corners by 1 + own/header/corner × d, and the breaks and one-on-ones it concedes by exp(conceded × d). */
export const WM300 = { own: 0.07, header: 0.07, corner: 0.07, conceded: 0.47 } as const
/** WM-301: the AI's mentality rule: the coach's level plus the score's term by the minute band (to 60, 61–75, 76 on), clamped to 1–5. */
export const WM301 = { bands: [60, 75], behind2: [0, 0, 1], behind1: [0, 1, 2], level: [0, 0, 0], ahead1: [-1, -1, -2], ahead2: [-1, -1, -1] } as const
/** WM-302: a break starts after a C1 loss in line l ≥ 3 with probability min(1, p[line] × exp(0.25 × dLoser) × v^0.5 × sRatio^0.5). */
export const WM302 = { p: { MF: 0.192, AM: 0.304, FW: 0.285 }, pace: 0.5, pass: 0.5 } as const
/** WM-303: how the break plays: its chance share, its lost/foul/kept shares, its one-on-one share, its shot constant and its on-target share. */
export const WM303 = { chance: 0.25, lost: 0.4, foul: 0.1, oneOnOne: 0.285, c: -1.95, onTarget: 0.36 } as const
/** WM-304: the one-on-one's share of an ordinary FW chance, the round share and cap, the shot constant and the on-target share. */
export const WM304 = { share: 0.12, round: 0.15, roundMax: 0.5, c: -1.53, onTarget: 0.48 } as const
/** WM-305: going round the goalkeeper: the empty-goal share, its size and the weights of the ten rest outcomes. */
export const WM305 = { goal: 0.211, size: 0.5, rest: { shot: 26.8, saved: 0.47, boxFoul: 12.5, foul: 3.0, keeper: 7.7, out: [5.7, 1.5, 0.6], recovered: 14.9, attackerFoul: 2.1, keep: 1.5 } } as const
/** WM-306: the goalkeeper's foul card shares in the area and outside it. */
export const WM306 = { box: { red: 0.05, yellow: 0.26 }, out: { red: 0.40, yellow: 0.60 } } as const
/** WM-307: counter-attack and one-on-one bands; the seventh (shots from breaks conceded behind by one against level) is the measure script's. */
export const WM307 = {
  breakShots: { min: 1.0, max: 1.9 }, breakGoals: { min: 0.14, max: 0.30 }, breakRatio: { min: 1.2, max: 1.6 },
  oneOnOnes: { min: 1.1, max: 1.5 }, oneOnOneScored: { min: 0.19, max: 0.27 }, rounds: { min: 0.16, max: 0.26 },
} as const
/** WM-309: commercial income, `pct`% of a division's media pot a season, shared by P^`power` over its clubs' sum, paid in matchday instalments on top of the pot. */
export const WM309 = { pct: 50, power: 2 } as const
/**
 * WM-310: the asking price: the cut of an AI club's listed clone's price and the step added for a club in need, a surplus
 * role or an old clone, and the share of his market value the cut stops at (`floor`, the 10th percentile of fee over value of the
 * listed players sold in [S71] [S72]); the margin over the club's estimate (`marginMid`, spread `marginSpread` of the
 * normal draw, clamped at `marginMin` and `marginMax`); the first bid's factor (`bidMid`, fall `bidPerWindow` a window and
 * `bidNoise` of the draw); the bargain's daily chance at price ratio `bargainMid`, maximum `bargainMax` and slope `bargainSlope`;
 * the least share of the announced price the seller reads the buyer's 1st, 2nd and later offers against (`hold`), and the slope of its
 * chance of a yes on a listed clone (`holdSlope`, WM-93).
 */
export const WM310 = {
  hold: [0.95, 0.88, 0.80], holdSlope: 0.15,
  cut: 0.10, cutStep: 0.05, floor: 0.34, marginMid: 1.3, marginSpread: 0.3, marginMin: 1.05, marginMax: 2.2,
  bidMid: 9, bidPerWindow: 0.3, bidNoise: 0.5, bargainMax: 0.25, bargainMid: 0.5, bargainSlope: 0.08,
} as const
/**
 * WM-311: the seller's chance of waiting for the money: `base` + `listed` when the clone is on the transfer list,
 * − `rival` when another club has an open purchase for him, − `perDay` × days left, clamped `min`…`max`.
 */
export const WM311 = { base: 0.7, listed: 0.2, rival: 0.25, perDay: 0.02, min: 0.1, max: 0.95 } as const
/**
 * WM-312: an AI club sells to buy: the chance a window's chase draw is below (`chance`), the slot-value gain a target must
 * beat the club's weakest starter by (`gainMin`), the share of a named clone's fee the club counts on (`price`), and how many
 * days before the window's last the chase stops (`lastDays`).
 */
export const WM312 = { chance: 0.2, gainMin: 12, price: 0.9, lastDays: 4 } as const
/**
 * WM-200: the scoreline band of a Liga Prima season, shares of its matches in %: 0-0, 1-1, 2-1, seven goals or more, won by three or more.
 * The limits of 2-1, seven goals or more and won by three or more leave room for the measured spread with the AI's sliders, the managers'
 * formations, the matchup term and familiarity (DEC-67, DEC-75, DEC-79, DEC-114; WM-184, WM-232).
 */
export const WM200 = {
  nil: { min: 5.5, max: 8.7 }, oneOne: { min: 8.4, max: 13.1 }, twoOne: { min: 13.6, max: 16.6 }, sevenPlus: { min: 1.6, max: 4.4 }, byThree: { min: 14.0, max: 20.5 },
} as const
/**
 * WM-201: the shape band: won by five or more, the first scorer wins, the side behind at half-time draws, the result changed after `late`' (%);
 * points' sd; the champion's points. The limits leave room for the measured spread with the AI's sliders, the matchup term and
 * familiarity (DEC-67, DEC-75, DEC-114; WM-184, WM-232).
 */
export const WM201 = {
  byFive: { min: 2.0, max: 3.4 }, firstWins: { min: 65.6, max: 74.4 }, halfDraws: { min: 11.8, max: 20.5 }, changed: { min: 14.0, max: 18.7 }, late: 80,
  pointsSd: { min: 16.5, max: 20.0 }, champion: { min: 84.9, max: 98 },
} as const
/**
 * WM-202: the scorer band: hat-tricks every `per` matches, the league's top scorer's goals, a club's top scorer's and top two's share of its
 * goals, goals by clones off the bench (%). The ceilings of the hat-tricks and of the top scorers' shares leave room for the measured
 * spread (DEC-67, DEC-118).
 */
export const WM202 = {
  hatTricks: { min: 7, max: 18.5 }, per: 380, topScorer: { min: 28, max: 34 }, topShare: { min: 24.9, max: 28.9 }, topTwoShare: { min: 41.5, max: 46.5 },
  bench: { min: 5, max: 12.0 },
} as const

// ── where the clone in control plays the ball, and why a ball is lost. Per-line tables run DF, DM, MF, AM, FW; per-step tables 1…5.
/**
 * WM-204: the composites the chain reads, each the mean of these current attributes with equal weights, and read as a z within
 * the class of the clone's slot (WM-152's DF; DM and MF; AM and FW): the distance from the mean of the side's outfield starters
 * of the class at kick-off, over the sd among the outfield clones of the lineups that play.
 */
export const WM204 = {
  pass: ['shortPassing', 'longPassing', 'vision'],
  carry: ['dribbling', 'ballControl', 'balance', 'strength'],
  defend: ['tackling', 'marking', 'strength'],
  intercept: ['anticipation', 'positioning'],
  press: ['workRate', 'aggression', 'stamina'],
} as const
/**
 * WM-205: on a contest won that moves the ball, the next line's weight × exp(b × P − b² / 2) by direction; from a wide lane the far
 * wide lane's by `far`. P is the clone in control's pass z less `centre` of his slot's class (DF; DM and MF; AM and FW), the mean
 * pass z of the clones in control measured on the engine; 0 in goal.
 */
export const WM205 = { up: 0.074, same: 0.081, down: -0.192, far: 0.334, centre: [0.411, 0.097, 0.140] } as const
/**
 * WM-206: the passer's pressure share by line, × the defending side's pressing step (rows the line, columns the step), × the
 * facing clone's press composite's factor with size `facing`; a pressed passer's lines two or more away × exp(away × (1 − share))
 * and his far wide lane × exp(far × (1 − share)), an unpressed passer's × exp(−away × share) and × exp(−far × share).
 */
export const WM206 = {
  share: [0.043, 0.036, 0.036, 0.048, 0.125],
  step: [
    [0.960, 0.983, 1, 1.014, 1.038], [0.887, 0.951, 1, 1.042, 1.116], [0.840, 0.930, 1, 1.061, 1.174],
    [0.857, 0.938, 1, 1.054, 1.152], [0.967, 0.986, 1, 1.011, 1.031],
  ],
  facing: 0.14, away: -0.719, far: -0.390,
} as const
/**
 * WM-207: the passing-style slider, by step: WM-205's weights of a move two lines or more up, one line up, the same line and a
 * lower line; the contest's chance of losing the ball (balls lost per minute of possession); the multiplier of WM-212's passes
 * per minute of possession.
 */
export const WM207 = {
  up2: [0.732, 0.886, 1, 1.091, 1.240], up1: [0.975, 0.990, 1, 1.007, 1.017], same: [1.056, 1.021, 1, 0.985, 0.963], down: [1.042, 1.016, 1, 0.989, 0.972],
  lost: [0.880, 0.952, 1, 1.036, 1.092], passRate: [1.147, 1.055, 1, 0.962, 0.910],
} as const
/** WM-208: against the defending side's pressing step, the side's weight of a move two lines or more up and of a high ball among the causes of WM-209. */
export const WM208 = { up2: [0.929, 0.970, 1, 1.025, 1.070], high: [0.909, 0.961, 1, 1.033, 1.091] } as const
/**
 * WM-211: on a move WM-205 draws from line 2 or higher, the passer's class (WM-210) sets where his moves back go: the DF line's entry
 * × exp(back[class]) and the entries of the lower lines rescaled to their total, so his share of moves back stays WM-205's. A class not
 * listed reads 0.
 */
export const WM211 = {
  back: { MF: 1, FW: 1.47 } as Readonly<Partial<Record<'GK' | 'CB' | 'FB' | 'MF' | 'FW', number>>>,
} as const
/**
 * WM-247: a move a player would play only by mistake: from the FW line into the own half (`back`: the goalkeeper state, the DF
 * or the DM line) or from a wide DF zone to the far wide DF zone (`box`, across the own box). On the followed match's record such a
 * move is a mistake with probability base[kind] × (pressed under WM-206's pressure) × exp(−decisions × ln(decisions / mean)) ×, under
 * pressure, exp(−composure × ln(composure / mean)), the clone in control's against the means of the lineups that play.
 */
export const WM247 = { base: { back: 0.02, box: 0.015 }, pressed: 3, decisions: 2, composure: 2 } as const
/**
 * WM-212: the passes and take-ons of the match's statistics. Each action gives the side with the ball a Poisson number of
 * passes at `passes` per minute of possession × WM-207's passRate, and of take-ons at `takeOns`; a pass is long at `long`, completed
 * at `longOk` long and `shortOk` otherwise, a take-on won at `takeOnOk`, each on the logit with the attribute terms and the term of
 * `fit` for its kind, which offsets the failures an action lost forces so that the engine's shares are Wyscout's.
 */
export const WM212 = {
  passes: 9.03, long: 0.106, longOk: 0.559, shortOk: 0.860, takeOns: 0.290, takeOnOk: 0.601, fit: { short: 1.379, long: 0.317, takeOn: 0.122 },
} as const
/**
 * WM-221: the side's strength in its passes and take-ons, `s` its WM-152 team term on the pitch, ln(O / Ō) + ln(Rs / R̄s): WM-212's
 * passes per minute of possession × scale × (1 + slope × max(0, s)), and `takeOn` × s on the logit of a take-on won.
 */
export const WM221 = { scale: 0.914, slope: 2.9, takeOn: -1.03 } as const
/** WM-213: the statistics band: passes and take-ons a match within ±countPct %, the pass completion and take-ons won (%) within ±sharePts. */
export const WM213 = { passes: 857.3, takeOns: 27.5, countPct: 10, completed: 82.8, won: 60.1, sharePts: 2.5 } as const
/** WM-222: New Career's coach clones, their count and their ages in whole years from minAge to maxAge. */
export const WM222 = { coaches: 200, worldClubs: 160, minAge: 35, maxAge: 70 } as const
/**
 * WM-223: a coach clone's retirement probability at the rollover, in percent at his age after ageing: 0 up to `from`,
 * `slow` more a year up to `knee`, `fast` more a year after it, at most `max`.
 */
export const WM223 = { from: 35, slow: 0.1, knee: 56, fast: 1, max: 95 } as const
/** WM-224: the age of the coach clone that joins the free coaches for each one who retires. */
export const WM224 = { age: 35 } as const
/**
 * WM-225: the coach bands of the long world runs: the retirements within retiredSd standard deviations of the table's
 * expectation, and the coach DNA free at least minPct % of the pack's coaches.
 */
export const WM225 = { retiredSd: 3, minPct: 5 } as const
/**
 * WM-227: the formations a coach of each era can know, by the year his career centres on (the median start year
 * of his spells' seasons); a formation is open from `from` (inclusive, none: always) to `before` (exclusive, none: still). A coach with no dated spell
 * reads `undated`. The libero formations are open to careers centred from 1950 to 1999. `counts[i]` of their sum know i + 1
 * formations, the spread of the coaches whose pages name formations.
 */
export const WM227: { undated: number; counts: readonly number[]; eras: readonly { from?: number; before?: number; formations: readonly string[] }[] } = {
  undated: 2025,
  counts: [27, 13, 7, 3, 7, 5, 2, 4],   // of the 68 coaches whose en or it Wikipedia page confirms a formation, how many know 1, 2, … 8
  eras: [
    { before: 1960, formations: ['2-3-5', '2-3-2-3', '3-2-2-3'] },
    { from: 1955, before: 1976, formations: ['4-2-4'] },
    { from: 1960, formations: ['4-4-2', '4-4-1-1', '4-3-3', '4-1-4-1', '4-2-3-1', '4-5-1', '4-1-2-1-2', '4-3-1-2', '4-3-2-1', '3-3-1-3'] },
    { from: 1990, formations: ['4-2-2-2', '4-6-0', '3-5-2', '3-4-3', '3-4-2-1', '3-4-1-2', '5-3-2', '5-4-1'] },
    { from: 1950, before: 2000, formations: ['1-3-3-3', '1-3-3-1-2', '1-2-5-2'] },
  ],
}
/**
 * WM-228: a club with a manager chooses only among the formations its manager knows (several); a club with
 * no manager among `unmanaged`, WM-18's first six.
 */
export const WM228 = { unmanaged: ['4-4-2', '4-3-3', '4-2-3-1', '4-1-2-1-2', '3-5-2', '5-3-2'] } as const
/** WM-229: the coach term of a side's live factor: `knowledge` on the manager's formation when he knows one, `preferred` on his first and `other` on each other when he knows several (2/3 and 1/2 of it, DEC-82), plus `motivate` × his motivating z. */
export const WM229 = { knowledge: 0.006, preferred: 0.004, other: 0.003, motivate: 0.002 } as const
/**
 * WM-240: a club's adaptation to its manager, 0–255 (P7): `start` at New Career, `arrival` when a new manager takes the
 * bench, `perMatch` more after each league or cup match the club plays, at most `max`. WM-229's knowledge term × adaptation / max.
 */
export const WM240 = { start: 255, arrival: 51, perMatch: 13, max: 255 } as const
/**
 * WM-254: a club's familiarity with each formation, `least`–`max` (P7); a formation it does not store, or a stored
 * value under `least` of a save from an older version, reads `least`. After each match (league, cup or friendly) the formation it kicked
 * off in gains `known` when its manager knows it (WM-227) and `unknown` otherwise, at most `max`, and each other formation it holds
 * above `least` falls by `drop` when the draw of its own stream is below (value − least) / (max − least). At each rollover a value's
 * part above `least` × `fall`, rounded down; a clone who joins from another club moves each value 1/`newcomer` of the way towards the
 * seller's. New Career: every formation at `start`, the manager's preferred at `preferred` and his others at `other`. WM-229's live
 * factor adds `term` × fam / max at every club; WM-228's choice adds `choice` × that to a formation's s.
 */
export const WM254 = { least: 38, start: 77, other: 102, preferred: 128, known: 5, unknown: 4, drop: 1, max: 255, fall: 0.9, newcomer: 25, term: 0.006, choice: 2 } as const
/** WM-241: the Accord's sale order: a club below −Cr `lineK` k for `matchdays` consecutive league matchdays sells within `window` more. */
export const WM241 = { lineK: 10_000, matchdays: 4, window: 4 } as const
/**
 * WM-234: a manager's style, discipline and game reading in the match. An AI club with a manager shifts WM-57's slider
 * choice by his style, `level − 3` added before the rounding, and plays passing style at his level; its side reads `style` ×
 * the share of the five sliders it plays at his levels in WM-229's coach term. Discipline and reading are 0–255 (P7); each reads
 * as z = clamp((x − centre) / star, −zMax, zMax): WM-169's card probabilities × (1 − card × z_disc), WM-232's lean gain ×
 * (1 + matchup × z_read), and WM-162's first substitution minute 65 − subStep × clamp(round(z_read), −1, 1). At the user's club
 * with no manager the three read neutral. `centre` is the mean value of the 159 managers a four-league world seats (163 and 165.1 on the new curve) and `star` 1.5 stars. `shift` 1 plays the manager's style on WM-57's sliders, 0 leaves them to the fit.
 */
export const WM234 = { style: 0.002, centre: { discipline: 163, reading: 165.1 }, star: 57, zMax: 2, card: 0.1, matchup: 0.15, subStep: 5, shift: 1 } as const
/** WM-230: WM-75's youth bonus under a manager, bonus × clamp(1 + perZ × his developing z, 0, maxFactor). */
export const WM230 = { perZ: 0.5, maxFactor: 2 } as const
/**
 * WM-231: the coach attribute bands: onMin–onMax % of the AI club-seasons with a manager on his formation at matchday 1,
 * and each slope or difference above 0 by at least `se` standard errors. "on" is on his preferred formation, the first of the
 * several he knows; his club plays the strongest of them (WM-228), so the band is the measured share.
 */
export const WM231 = { onMin: 45, onMax: 70, se: 2 } as const
/**
 * WM-209: the cause of a ball lost in play (C1) and of a ball out of play off the side (C2), drawn from the line's shares (%) with each
 * weight × exp(b × z − b² / 2) for the clone in control's pass (p) and carry (c) composites and the facing clone's defend (d) and
 * intercept (i) composites, then renormalised.
 */
export const WM209 = {
  inPlay: {
    ground: [16.7, 27.4, 32.4, 37.2, 18.3], high: [22.8, 26.7, 20.0, 9.5, 0.8], cross: [0.0, 0.0, 0.0, 4.0, 38.7], header: [8.5, 13.5, 11.5, 7.4, 2.8],
    passDuel: [11.2, 13.9, 11.0, 8.9, 6.7], duel: [5.1, 12.5, 18.7, 25.1, 24.8], touch: [2.0, 4.1, 6.1, 7.9, 7.9], clearance: [33.6, 1.7, 0.3, 0.1, 0.0],
  },
  out: {
    duel: [9.5, 16.1, 18.0, 21.7, 35.3], ground: [3.4, 14.9, 21.7, 26.4, 9.7], high: [4.8, 18.4, 24.1, 12.6, 1.0], cross: [0.0, 0.0, 0.0, 2.4, 17.1],
    header: [0.8, 3.5, 3.2, 3.2, 1.6], clearance: [49.8, 24.7, 10.1, 5.0, 1.1], touch: [31.7, 22.4, 22.9, 28.6, 34.1],
  },
  outCentre: {
    duel: [5.3, 11.9, 7.3, 10.2, 15.2], ground: [2.3, 21.3, 30.4, 47.7, 22.8], high: [4.5, 41.6, 52.3, 28.4, 2.0], cross: [0.0, 0.0, 0.0, 0.0, 3.0],
    header: [0.7, 3.1, 1.9, 3.4, 8.1], clearance: [80.3, 18.5, 6.5, 5.1, 1.5], touch: [6.9, 3.6, 1.5, 5.2, 47.2],
  },
  outWide: {
    duel: [13.1, 16.9, 20.8, 24.4, 31.8], ground: [5.8, 14.5, 21.6, 22.8, 9.4], high: [8.3, 13.2, 11.3, 4.6, 0.4], cross: [0.0, 0.0, 0.0, 0.6, 9.1],
    header: [1.0, 3.7, 3.9, 3.7, 1.2], clearance: [48.2, 26.6, 12.1, 6.3, 2.1], touch: [23.7, 25.2, 30.2, 37.7, 46.0],
  },
  taken: { p: 0.018, c: 0.057, i: 0.14 }, passOut: { p: 0.124 }, passDuel: { p: 0.124 }, duel: { p: -0.090, c: -0.058, d: 0.141 },
  touch: { p: -0.141 }, clearance: { p: 0.051, c: -0.045 },
} as const
/**
 * WM-187: a goal kick lands on a line of the Wyscout goal-kick table: long, to the MF, AM or FW line, with
 * σ(cLong + bLong × x), else short, to the DF or DM line; a team-mate receives it with its line's share in `won` (DF … FW),
 * which x moves on a long kick by cWon + bWon × x on the logit. x = ln(distribution / mean) of the keeper, 0 with nobody in goal.
 */
export const WM187 = {
  long: [0.322, 0.643, 0.035], short: [0.547, 0.453], won: [0.974, 0.833, 0.51, 0.412, 0.298],
  cLong: 0.93, bLong: 2.18, cWon: -0.02, bWon: 0.6,
} as const

// ── the legend's career in the clone's 
/** WM-188: the rising line of every WM-5 curve reads perYear × (the legend's prime age − pivot) years later, clamped to ±max. */
export const WM188 = { pivot: 26, perYear: 0.5, max: 2 } as const
/** WM-189: longevity shift = clamp(perYear × (the legend's career-end age − the role's mean), −max, +max), at least 0 while the legend plays. */
export const WM189 = { perYear: 0.5, outfieldMean: 35.7, goalkeeperMean: 38.0, max: 3 } as const
/** WM-190: from fromAge a clone adds up its WM-69 experience as E30; from fromAge the decline rate of `attrs` × max(0, 1 − E30 / stop), matchday by matchday. */
export const WM190 = {
  fromAge: 30, stop: 50, attrs: ['vision', 'decisions', 'positioning', 'anticipation', 'composure', 'shortPassing', 'longPassing'],
} as const
/** WM-191: an injury of fromMatchdays or more lowers the potential of the 10 physical sub-attributes by `step`, again for each further one. */
export const WM191 = { fromMatchdays: 26, step: 0.03 } as const

// ── a role for every sub-attribute 
/** WM-192: on a slot the legend does not list, the loss 1 − f × clamp(1 − perZ × z(versatility), min, max), z on the clones' scale. */
export const WM192 = { perZ: 0.1, min: 0.5, max: 1.5, mean: 154.3, sd: 39.6 } as const
/**
 * WM-193: an outfield clone's minutes on an outfield slot whose WM-19 level is below `cap` raise its value there by
 * round(WM20.perLevel × minutes / need) a match, up to `capValue`; need = matches × minutes / clamp(1 + perZ × z(roleLearning), min, max).
 */
export const WM193 = { cap: 3, capValue: 170, matches: 19, minutes: 90, perZ: 0.5, min: 0.5, max: 1.5, mean: 170.9, sd: 32.7 } as const
/** WM-194: lead = perLn × ln(captain's leadership / the mean of the captains of the lineups that play). */
export const WM194 = { perLn: 0.03, list: 3 } as const   // the user lists up to 3 captains in order
/** WM-195: in its first `matches` matches at a club after a signing, day − dip × (1 − n / matches) × clamp(−z(adaptability), 0, max). */
export const WM195 = { dip: 0.05, matches: 10, max: 2, mean: 168.0, sd: 33.6 } as const
/** WM-196: in the goalkeeper state the GK row's MF, AM and FW entries × exp(tilt × x), x the keeper's WM-187 term; the GK entry keeps the state (DEC-67). */
export const WM196 = { tilt: 1.9 } as const

/**
 * The Wyscout tables of docs/match-priors.md behind WM-153, WM-174 (and WM-176's lanes): the next line when a side keeps
 * the ball (rows and columns GK, DF, DM, MF, AM, FW), the FW row of the centre and of the wide zones, the next lane (L, C, R), the line where the side taking the ball has it
 * (rows the losing line), and the throw-in's line (rows the line where the ball went out, DF…FW; columns DF…FW).
 */
export const PRIORS = {
  lineMove: [
    [0.387, 0.167, 0.168, 0.100, 0.121, 0.057], [0.034, 0.473, 0.197, 0.113, 0.120, 0.063], [0.011, 0.097, 0.396, 0.165, 0.211, 0.120],
    [0.005, 0.060, 0.148, 0.354, 0.256, 0.177], [0.004, 0.047, 0.113, 0.110, 0.505, 0.221], [0.004, 0.046, 0.100, 0.073, 0.111, 0.667],
  ],
  fwMove: { centre: [0.004, 0.043, 0.094, 0.054, 0.057, 0.747], wide: [0.004, 0.046, 0.108, 0.082, 0.148, 0.613] },
  laneMove: [[0.560, 0.229, 0.211], [0.214, 0.572, 0.214], [0.211, 0.229, 0.560]],
  lostLine: [
    [0.014, 0.107, 0.205, 0.143, 0.200, 0.330], [0.015, 0.115, 0.203, 0.153, 0.229, 0.284], [0.037, 0.220, 0.288, 0.167, 0.190, 0.098],
    [0.064, 0.291, 0.306, 0.147, 0.134, 0.058], [0.107, 0.333, 0.286, 0.118, 0.107, 0.048], [0.200, 0.278, 0.238, 0.127, 0.114, 0.043],
  ],
  throwIn: {
    other: [[0.013, 0.080, 0.080, 0.308, 0.519], [0.053, 0.205, 0.192, 0.456, 0.093], [0.122, 0.433, 0.288, 0.148, 0.006], [0.241, 0.624, 0.105, 0.023, 0.001], [0.601, 0.291, 0.042, 0.030, 0.013]],
    own: [[0.189, 0.392, 0.175, 0.193, 0.049], [0.035, 0.339, 0.232, 0.288, 0.105], [0.004, 0.088, 0.213, 0.433, 0.261], [0.002, 0.019, 0.057, 0.451, 0.471], [0.016, 0.083, 0.075, 0.183, 0.641]],
  },
} as const

// ── the thirty-season economy and market bands (§20), read by the long harness
/** WM-117: league wages / league revenue in every season, in percent. */
export const WM117 = { wagePct: { min: 54, max: 80 } } as const
/** WM-118: from `fromSeason`, signings per club per season and the share of purchases with an AI club on both sides, in percent. */
export const WM118 = { fromSeason: 2, signings: { min: 3, max: 10 }, aiPct: { min: 80, max: 95 } } as const
/** WM-119: the most consecutive matchdays a club stays below Cr 0; the richest club's season revenue / the league median, at most. */
export const WM119 = { negativeMatchdays: 76, revenueRatio: 13.8 } as const
/** WM-120: the standard deviation of popularity (0–255) across the league's clubs at season end. */
export const WM120 = { sd: { min: 25.5, max: 63.75 } } as const   // popularity on 0–255
/** WM-121: corr(ln M, ln V*) at least `corr`; the median of |M / V* − 1| in percent. */
export const WM121 = { corr: 0.95, devPct: { min: 3, max: 15 } } as const
/**
 * WM-235: market values read in bands of Cr 10M; the most valuable eligible clone at the clubs at each season end is worth
 * at least `topLowM` in the run's lowest season and at most `topHighM` (WM-106's ceiling) in its highest, Cr M.
 */
export const WM235 = { topLowM: 40, topHighM: 99.9 } as const
/**
 * WM-239: shirt sponsors. `brands` companies in the setting; a fee a season of round(base × equalPct% of the division's pot over
 * its clubs × (popularity / the division's mean popularity)^exp) k; `years` seasons a contract, the first ending in season 1…firstMax; a
 * trophy pays `bonusPct`% of the fee. EqualPct is WM-100's equal share of an earlier split, kept so the fees did not move with the media split.
 */
export const WM239 = { brands: 48, base: 0.18, exp: 2.5, years: 3, firstMax: 3, bonusPct: 25, equalPct: 85 } as const
/**
 * WM-122: from `fromSeason`, expiries into free agency per club per season and free agents at the opening of the summer window. The free agents'
 * ceiling from 160 to 161 with WM-232's matchup term (160.5 on seeds 1–10, DEC-80, 2026-11-26). `world`: in the world's long run, of every size, each tier's expiries at least `expiriesMin`, since the pre-contracts sign expiring
 * clones before they reach free agency; the 20-club fixture keeps 0.5.
 */
export const WM122 = { fromSeason: 2, expiries: { min: 0.5, max: 4.0 }, freeAgents: { min: 40, max: 161 }, world: { expiriesMin: 0.4 } } as const
/**
 * WM-115 in long mode (DEC-72): the floors of the draw share (percent) and of champion points in every season; WM-60's and WM-62's other limits hold.
 * The champion floor from 80.7 to 79.6 with WM-232's matchup term (79.7 on seeds 1–10 and 80.4 on seeds 11–20, DEC-80, 2026-11-26).
 * `world` (DEC-73), the four-league world's long run per tier (`[Liga Prima, Liga Secunda]`): goals per match at most `goalsMax`, draws at
 * least `drawPctMin` percent, away wins at most `awayPctMax` percent, the world's long run of every
 * size: champion points at least `championMin`, since the pre-contracts even the leagues out; the 20-club fixture keeps the others.
 * DEC-119: the Liga Secunda's goals per match at most 3.51, from 3.44.
 */
export const WM115 = {
  drawPctMin: 19.4, championMin: 79.6,
  world: [{ goalsMax: 3.42, drawPctMin: 16.9, awayPctMax: 37.2, championMin: 75 }, { goalsMax: 3.51, drawPctMin: 17.5, awayPctMax: 37.0, championMin: 75 }],
} as const
/** WM-116 in the four-league world's long run (DEC-73): the club strength sd at most `sdMax` per tier; the 20-club fixture keeps WM-17's 0.100. */
export const WM116 = { world: [{ sdMax: 0.113 }, { sdMax: 0.122 }] } as const
/**
 * WM-242: a clone's popularity, an integer 0–255 (P7). At creation `stature` × (statureScore − `statureFrom`) × the age share
 * clamp((age − `ageFrom`) / `ageYears`, 0, 1) plus `sd` × N(0,1); at each season end `trophy` × (255 − P) / 255 for each trophy and
 * for the division's most goals, then `revert` of the gap above the base `base` × club popularity × min(1, starts / `startsFull`).
 */
export const WM242 = { stature: 36, statureFrom: 2.5, ageFrom: 15, ageYears: 9, sd: 12, max: 255, trophy: 16, revert: 0.2, base: 0.5, startsFull: 19 } as const
/** WM-243: a match's step, `k` × (rating − `mean` + goals) × (club + opponent popularity) / 255 × the room toward 255 or 0. */
export const WM243 = { k: 4, mean: 6.1 } as const
/** WM-244: V* and the wage demand × (`base` + `per` × P / 255); a signing club gains `club` × max(0, P − its popularity). */
export const WM244 = { base: 0.9, per: 0.3, club: 0.05 } as const
/**
 * WM-246: a window day's transfer rumours: at most `cap` a day. A clone is notable as one of the `starters` most valuable
 * eligible clones of a club of the user's league, one of the world's `top` most valuable club clones, or a clone the user's club
 * opened a purchase of; links, with no talks behind them, make about `linkShare` of the rumours printed.
 */
export const WM246 = { cap: 4, starters: 11, top: 30, linkShare: 0.35 } as const
/**
 * WM-249: the players of each role and the coaches each world size needs, by size key (WM-248: the leagues, `s` with Liga
 * Secunda), so that at least WM-137's and WM-225's 5 % of the DNA stay free: per role the most DNA in use at any draw (the season-1
 * draft and every youth draw) divided by 0.95, or that DNA plus the next draw's intake when larger; for the coaches the most coach
 * DNA in use at any matchday 1 divided by 0.95; measured on the official almanac over 4 runs of 25 seasons from seed 1 (2026-12-10).
 */
export const WM249 = {
  players: {
    '2': { P: 204, D: 528, M: 535, F: 387 },
    '3': { P: 305, D: 798, M: 794, F: 589 },
    '4': { P: 408, D: 1069, M: 1063, F: 782 },
    '2s': { P: 397, D: 1050, M: 1056, F: 783 },
    '3s': { P: 603, D: 1577, M: 1569, F: 1158 },
    '4s': { P: 800, D: 2086, M: 2111, F: 1533 },
  },
  coaches: { '2': 109, '3': 165, '4': 218, '2s': 207, '3s': 312, '4s': 411 },
} as const

/**
 * WM-253: pre-contracts. Another club's clone in his last season may be approached from the winter window's day 1 to the
 * season's last matchday; the clone's score of the move adds `timeMax` × (m − 19) / 19, m the matchday about to be played (19 in
 * the winter window). An AI club opens on matchdays from `fromMatchday` when its id + m is a multiple of `matchdayEvery`, over
 * the `weakest` slots of next season's lineup, for a gain of WM-109's `gainMin` and a chance of joining of at least `joinBar`.
 * A clone answers no sooner than `hearsDays` days after the first still-open pre-contract with him opened, one matchday later
 * outside the windows, and at once on the winter window's deadline day or the season's last matchday. His score falls by
 * `crowd.per` for each pre-contract the club has signed for next season beyond `crowd.free`.
 */
export const WM253 = { fromMatchday: 20, timeMax: 0.5, joinBar: 0.35, weakest: 2, matchdayEvery: 4, hearsDays: 2, crowd: { free: 2, per: 0.75 } } as const
/**
 * WM-255: an AI club at kick-off chooses its formation with its opponent in view: each formation lineup's score adds
 * the cover term (gap × shape × temper), the matchup term on WM-232's two lean gains and `preferred` on the manager's
 * preferred formation; the opponent is read through its WM-228 auto-lineup.
 */
export const WM255 = { cover: 0.04, gap: 0.12, back: 4.5, backSpan: 1.5, holding: 0.5, temper: 0.5, boldSpan: 4, matchup: 0.5, reading: 0.25, preferred: 0.01 } as const
/** WM-270: the share of a loanee's wage the borrower pays, in percent (0, 25, 50, 75 or 100). */
export const WM270 = { shares: [0, 25, 50, 75, 100] as const }
/** WM-271: a loan's borrower makes at most `maxOffers` offers; the owner counters at a higher share. */
export const WM271 = { maxOffers: 3 } as const
/**
 * WM-272: the owner's loan answer, L = `base` + place (`starter` or `cover`) + age (`ageYoung` up to `youngTo`, `ageMid` up to
 * `midTo`) + `share` × (s − `shareMid`) / `shareStep` + `listed` + money (`money` × the same step) and p = 1 / (1 + exp(−L)); it
 * ends the talks between p and p + (1 − p) × `end`, and counters at the lowest share whose p is at least `counterBar`.
 */
export const WM272 = {
  base: -0.6, starter: -3.5, cover: -1, ageYoung: 0.8, youngTo: 21, ageMid: 0.4, midTo: 23,
  share: 0.6, shareMid: 50, shareStep: 25, listed: 1, money: 0.4, end: 0.25, counterBar: 0.5,
} as const
/**
 * WM-273: the clone's loan score drops the wage term and refuses below `refuseBelow`; its level is the popularity gap
 * alone, WM-97's `weight` × clamp(1 + z, 0, 2) × `levelW` × (the borrower's popularity − his owner's) / WM-97's `levelPer`, at
 * every age, with no λ or tier part (DEC-137).
 */
export const WM273 = { refuseBelow: -0.5, levelW: 0.8 } as const
/**
 * WM-274: an AI club's loan list holds its non-starters aged `youngTo` or under, its surplus by role, and its unused older
 * non-starters (aged above `youngTo`, a lineup slot's bench cover counted as unused only when `unusedCovers`). Of these the
 * strongest, up to `listMax` with the clones it has lent.
 */
export const WM274 = { youngTo: 18, unusedCovers: false, listMax: 4 } as const
/**
 * WM-275: AI loans in: a club borrows a starter only when the clone's chance of joining is at least `joinStarter`, bench
 * cover at least `joinCover`, and the owner's yes (WM-272, no draw) at least `ownerBar`. At most `askMax` AI clubs ask for a
 * clone in a window, a club asks for none with `loaneesMax` loanees and open loan talks, and need (4) takes a clone aged `reserveTo`
 * or under who would be the first reserve of his role and joins at `joinReserve` or more.
 */
export const WM275 = {
  joinStarter: 0.35, joinCover: 0.5, ownerBar: 0.6, askMax: 3, reserveTo: 25, joinReserve: 0.35, loaneesMax: 4,
} as const
/**
 * WM-277: the loan bands: loans per club per season between `perClub.min` and `perClub.max`, and the share of loaned clones
 * aged `youngAge` or under between `youngPct.min` and `youngPct.max` %. Printed and not judged: the share of loans to a less popular
 * club, the loanees' share of the borrowers' starts and the loans by share. Big-five clubs held 2.3–3.31 loanees a season [S44, S45],
 * the 75 leagues' squads averaged about 2.5 [S46], and 27.9% of loanees were aged 21 or under [S46].
 */
export const WM277 = { perClub: { min: 1.5, max: 5.0 }, youngPct: { min: 20, max: 40 }, youngAge: 21 } as const
/**
 * WM-280: board objectives. The league demand moves by `popularityPerPlace` popularity points a place; the expected place
 * blends today's rank with the mean of the last `seasons` finishes by weight `past`; the objective is the title below `title`,
 * the top 3 below `top3`, the top half below half the clubs plus 0.5, else staying up, rising at most one level a season in
 * the same tier. The league cup objective is the semi-final below `cupSemi`, the quarter-final below `cupQuarter`, else none.
 */
export const WM280 = { popularityPerPlace: 25, title: 1.5, top3: 3.5, cupSemi: 2.5, cupQuarter: 6.5, past: 0.5, seasons: 3 } as const
/**
 * WM-281: board confidence. A kept manager starts at `carry` × last review's confidence + `carry` × `start`; form decays by
 * `formDecay` and keeps hundredths; results are `results` × form / 100; place weighs `placeBelow` a place below the objective and
 * `placeAbove` a place above, capped at `placeAboveCap`; fans are `fans` × (ticket form − 1) × popularity / the division's mean;
 * money takes `budget` off below Cr 0 and `wages` off below 0 wage room; expected points use `slope` in the goal-rate exponents.
 */
export const WM281 = { start: 160, carry: 0.5, formDecay: 0.8, results: 12, placeBelow: 3, placeAbove: 2, placeAboveCap: 5, fans: 100, budget: 20, wages: 10, slope: 1.5 } as const
/**
 * WM-282: sacking during the season. A manager is protected for `protect` league matches; the threshold is `threshold`
 * less (reputation − popularity) / `patience`, clamped `low`…`high`; the sacking chance is `peak` × ((T − C) / T)² below it, times
 * 1 − points / `safePoints` over the club's last `recent` league matches, and 0 after a league win.
 */
export const WM282 = { protect: 10, threshold: 130, patience: 4, low: 90, high: 160, peak: 2.5, recent: 5, safePoints: 10 } as const
/**
 * WM-283: the season-end review. Confidence moves `met` for an objective met, `met` + `beaten` a level beaten and −`missed`
 * a level missed, or `titleClose` for a miss of 1 against the title; `cupMet` for a cup objective met, −`cupMissed` for one missed, −`money` for each money objective missed;
 * `trophy` for a trophy won (the league cup, the first and the second continental cup). The
 * sacking chance is `peak` × (T − C) / T, with floors `missTwo` for a miss of 2, `missThree` for 3 or more and `relegated` for
 * a relegated Liga Prima club against a top-half objective, capped at `cap`; 0 when the club won a continental cup and was not relegated.
 */
export const WM283 = { met: 20, beaten: 15, missed: 25, titleClose: -8, cupMet: 5, cupMissed: 10, money: 10, trophy: { league: 15, victorum: 50, bellatorum: 30 }, peak: 0.9, missTwo: 0.6, missThree: 0.8, relegated: 0.95, cap: 0.95 } as const
/**
 * WM-284: reputation. A league title adds `titlePrima` in the Liga Prima or a league without Liga Secunda, `titleSecunda`
 * in the Liga Secunda; promotion `promotion`; the league cup `leagueCup`; a continental cup `continental`; the league objective
 * `beaten` a level beaten, `met` met and −`missed` a level missed; relegation or leaving `relegated`; each sacking `sacked` off.
 * It then moves toward its start by `pull`.
 */
export const WM284 = { titlePrima: 12, titleSecunda: 6, promotion: 6, leagueCup: 6, continental: 12, beaten: 4, met: 3, missed: 4, relegated: 8, sacked: 6, pull: 0.15 } as const
/**
 * WM-285: the empty bench. A free coach accepts at `accept` less `perPoint` a reputation point above the club's popularity,
 * clamped `floor`…`accept`; bench offers take ids from `offerBase`.
 */
export const WM285 = { accept: 0.95, perPoint: 0.01, floor: 0.3, offerBase: 1000000 } as const
/** WM-286: the board is worried the first time in a season the user's confidence falls under its threshold plus `worried`. */
export const WM286 = { worried: 20 } as const
/** WM-287: the long-run board bands, each `[low, high]`: sackings per club-season by tier, first-half and last-third shares, relegated shares and tenure. */
export const WM287 = { primaRate: [0.25, 0.55], secundaRate: [0.34, 0.90], firstHalf: [0.45, 0.65], lastThird: [0.55, 0.90], relegatedPrima: [0.50, 0.85], leavingSecunda: [0.65, 0.95], tenure: [0.7, 2.9] } as const
