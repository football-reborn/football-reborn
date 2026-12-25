// The season bands of docs/world-model.md §13, §24, §27, §28, §31, §47, §48 and §49 (WM-17, WM-59…WM-66, WM-76, WM-163, WM-167, WM-182, WM-183,
// WM-186, WM-197, WM-200…WM-202, WM-213, WM-277, WM-287, WM-307), the Liga Secunda's (WM-138),
// the long-run bands of §13, §20 and §23 (WM-50, WM-67, WM-77, WM-81, WM-82, WM-115…WM-122, WM-150), the four-league world's
// (§22: WM-126, WM-137, WM-139…WM-143, WM-225), WM-287's board bands (§46), the coach attribute bands (§33: WM-231), the slider mode's (WM-58) and their evaluation. Every limit is read from constants.ts; a band passes when its
// value lies inside the closed interval.
import {
  WM17, WM50, WM58, WM164, WM165, WM166, WM59, WM60, WM61, WM62, WM63, WM64, WM65, WM66, WM67, WM76, WM77, WM81, WM82, WM150, WM163, WM167, WM182, WM183, WM186, WM197,
  WM115, WM116, WM117, WM118, WM119, WM120, WM241, WM121, WM122, WM235, WM137, WM138, WM139, WM140, WM141, WM142, WM143, WM200, WM201, WM202, WM213, WM307, WM222, WM225, WM231,
  WM277, WM287, WM124, WM125,
} from '../src/constants.ts'

/**
 * One limit pair on one metric; `label` names the metric when a rule holds several bands. A band with `minSeasons`
 * is judged only on a run of at least that many seasons, and printed otherwise.
 */
export interface Band { id: string; label: string; metric: string; min: number; max: number; minSeasons?: number }
export interface BandResult extends Band { value: number; pass: boolean }

const pct = (x: number) => x / 100

/** WM-61 (DEC-57), WM-163's home, draw and away gaps (DEC-136) and its slope, and WM-200…WM-202 are judged on 100 seasons; the balance tier's 20 print them. */
export const GATE_SEASONS = 100

export const SEASON_BANDS: readonly Band[] = [
  { id: 'WM-17', label: '', metric: 'strengthSd', min: WM17.min, max: WM17.max },
  { id: 'WM-59', label: '', metric: 'goalsPerMatch', min: WM59.min, max: WM59.max },
  { id: 'WM-60', label: 'home', metric: 'homeShare', min: pct(WM60.homePct.min), max: pct(WM60.homePct.max) },
  { id: 'WM-60', label: 'draw', metric: 'drawShare', min: pct(WM60.drawPct.min), max: pct(WM60.drawPct.max) },
  { id: 'WM-60', label: 'away', metric: 'awayShare', min: pct(WM60.awayPct.min), max: pct(WM60.awayPct.max) },
  { id: 'WM-61', label: '', metric: 'nilShare', min: pct(WM61.minPct), max: pct(WM61.maxPct), minSeasons: GATE_SEASONS },
  { id: 'WM-62', label: '', metric: 'championPoints', min: WM62.min, max: WM62.max },
  { id: 'WM-63', label: '', metric: 'lastPoints', min: WM63.min, max: WM63.max },
  { id: 'WM-64', label: '', metric: 'spearman', min: WM64.min, max: WM64.max },
  { id: 'WM-65', label: 'lost', metric: 'lostPerClub', min: WM65.lost.min, max: WM65.lost.max },
  { id: 'WM-65', label: 'injuries', metric: 'injuriesPerClub', min: WM65.injuries.min, max: WM65.injuries.max },
  { id: 'WM-65', label: 'long', metric: 'longInjuryShare', min: pct(WM65.longPct.min), max: pct(WM65.longPct.max) },
  { id: 'WM-66', label: '', metric: 'formationMaxShare', min: 0, max: pct(WM66.maxPct) },
  { id: 'WM-76', label: 'mean', metric: 'ratingMean', min: WM76.mean.min, max: WM76.mean.max },
  { id: 'WM-76', label: 'sd', metric: 'ratingSd', min: WM76.sd.min, max: WM76.sd.max },
  { id: 'WM-76', label: `≥ ${WM76.highFrom.toFixed(1)}`, metric: 'ratingHighShare', min: pct(WM76.highPct.min), max: pct(WM76.highPct.max) },
  ...chainBands(),
  ...resultBands(),
  { id: 'WM-277', label: 'loans per club', metric: 'loansPerClub', min: WM277.perClub.min, max: WM277.perClub.max },
  { id: 'WM-277', label: 'loaned clones aged 21 or under', metric: 'loanYoungShare', min: pct(WM277.youngPct.min), max: pct(WM277.youngPct.max) },
]

// WM-200…WM-202: the scorelines, the shape of results and the scorers of a season, around Wyscout's five leagues.
function resultBands(): Band[] {
  type Limits = { min: number; max: number }
  const share = (id: string, label: string, metric: string, x: Limits): Band => ({ id, label, metric, min: pct(x.min), max: pct(x.max), minSeasons: GATE_SEASONS })
  const plain = (id: string, label: string, metric: string, x: Limits): Band => ({ id, label, metric, min: x.min, max: x.max, minSeasons: GATE_SEASONS })
  return [
    share('WM-200', '0-0', 'nilShare', WM200.nil),
    share('WM-200', '1-1', 'oneOneShare', WM200.oneOne),
    share('WM-200', '2-1', 'twoOneShare', WM200.twoOne),   // widened for the measured spread (DEC-94, DEC-114)
    share('WM-200', 'seven goals or more', 'sevenPlusShare', WM200.sevenPlus),   // widened for the measured spread
    share('WM-200', 'won by three or more', 'byThreeShare', WM200.byThree),   // widened: 15.0% → 14.0% (DEC-67); → 13.7% (DEC-75); → 13.6% (DEC-79); back at 14.0% 
    share('WM-201', 'won by five or more', 'byFiveShare', WM201.byFive),   // widened: 2.0% → 1.9% (DEC-75); back at 2.0% 
    share('WM-201', 'the first scorer wins', 'firstScorerWins', WM201.firstWins),
    share('WM-201', 'the side behind at half-time draws', 'halfBehindDraws', WM201.halfDraws),
    share('WM-201', `the result changed after ${WM201.late}'`, 'changedLate', WM201.changed),   // widened: 14.4% → 14.2% (DEC-67); 14.0% at DEC-94
    plain('WM-201', 'points\' sd over the clubs', 'pointsSd', WM201.pointsSd),   // 17.2 → 16.5 at DEC-114
    plain('WM-201', 'the champion\'s points', 'championPoints', WM201.champion),   // 85 → 84.9 at DEC-114
    plain('WM-202', `hat-tricks every ${WM202.per} matches`, 'hatTricks', WM202.hatTricks),
    plain('WM-202', 'the league\'s top scorer, goals', 'topScorer', WM202.topScorer),
    share('WM-202', 'a club\'s top scorer, share of its goals', 'clubTopShare', WM202.topShare),   // widened for the measured spread (DEC-67)
    share('WM-202', 'a club\'s top two scorers, share of its goals', 'clubTopTwoShare', WM202.topTwoShare),   // widened: 46.3% → 46.5% (DEC-67)
    share('WM-202', 'goals by clones off the bench', 'benchGoalShare', WM202.bench),
  ]
}

// WM-163 against WM-25…WM-27, WM-167, WM-182, WM-183 (DEC-48 tolerances), WM-186, WM-197, WM-213 and WM-307, as the script's referenceBands and chainBands.
function chainBands(): Band[] {
  const around = (id: string, label: string, metric: string, x: number, d: number): Band => ({ id, label, metric, min: x - d, max: x + d })
  const counts: Record<keyof typeof WM183.counts, string> = {
    fouls: 'fouls per match', firstYellows: 'first yellow cards per match', sendingsOff: 'sendings-off per match', freeKicks: 'free kicks per match',
    penalties: 'penalties per match', corners: 'corners per match', throwIns: 'throw-ins per match', goalKicks: 'goal kicks per match',
    offsides: 'offsides per match', headedShots: 'headed shots per match',
  }
  return [
    around('WM-163', 'goals per match, chain − WM-25', 'goalsGap', 0, WM163.goals),
    { ...around('WM-163', 'home wins, chain − WM-27', 'homeGap', 0, pct(WM163.resultPts)), minSeasons: GATE_SEASONS },
    { ...around('WM-163', 'draws, chain − WM-27', 'drawGap', 0, pct(WM163.resultPts)), minSeasons: GATE_SEASONS },
    { ...around('WM-163', 'away wins, chain − WM-27', 'awayGap', 0, pct(WM163.resultPts)), minSeasons: GATE_SEASONS },
    { id: 'WM-163', label: 'slope of club points on expected points', metric: 'slope', min: WM163.slope.min, max: WM163.slope.max, minSeasons: GATE_SEASONS },
    { id: 'WM-167', label: 'shots per match', metric: 'shotsPerMatch', min: WM167.shots.min, max: WM167.shots.max },
    { id: 'WM-167', label: 'conversion', metric: 'conversion', min: pct(WM167.conversionPct.min), max: pct(WM167.conversionPct.max) },
    { id: 'WM-167', label: 'shots on target', metric: 'onTargetShare', min: pct(WM167.onTargetPct.min), max: pct(WM167.onTargetPct.max) },
    // widened for the measured spread, the AI's sliders included (DEC-75, DEC-94)
    { id: 'WM-167', label: 'possession sd over matches', metric: 'possessionSd', min: pct(WM167.possessionSdPts.min), max: pct(WM167.possessionSdPts.max) },
    { id: 'WM-167', label: 'largest gap of a quarter hour\'s goal share to Wyscout, points', metric: 'quarterGap', min: 0, max: WM167.quarterPts },
    around('WM-182', 'defenders\' share of goals', 'defenderGoalShare', pct(WM182.defendersPct), pct(WM182.defendersPts)),
    around('WM-182', 'own goals\' share of goals', 'ownGoalShare', pct(WM182.ownPct), pct(WM182.ownPts)),
    ...Object.entries(counts).map(([metric, label]) => {
      const x = WM183.counts[metric as keyof typeof counts]
      return { id: 'WM-183', label, metric, min: x * (1 - pct(WM183.countPct)), max: x * (1 + pct(WM183.countPct)) }
    }),
    around('WM-183', 'added minutes, first half', 'addedFirst', WM183.added[0], WM183.addedMinutes),
    around('WM-183', 'added minutes, second half', 'addedSecond', WM183.added[1], WM183.addedMinutes),
    { id: 'WM-186', label: 'woodwork per match', metric: 'woodwork', min: WM186.perMatch.min, max: WM186.perMatch.max },
    { id: 'WM-197', label: 'woodwork back in play', metric: 'woodworkInPlay', min: WM197.inPlay.min, max: WM197.inPlay.max },
    { id: 'WM-213', label: 'passes per match', metric: 'passesPerMatch', min: WM213.passes * (1 - pct(WM213.countPct)), max: WM213.passes * (1 + pct(WM213.countPct)) },
    around('WM-213', 'passes completed', 'passCompletion', pct(WM213.completed), pct(WM213.sharePts)),
    { id: 'WM-213', label: 'take-ons per match', metric: 'takeOnsPerMatch', min: WM213.takeOns * (1 - pct(WM213.countPct)), max: WM213.takeOns * (1 + pct(WM213.countPct)) },
    around('WM-213', 'take-ons won', 'takeOnSuccess', pct(WM213.won), pct(WM213.sharePts)),
    { id: 'WM-307', label: 'shots from breaks per match', metric: 'breakShotsPerMatch', min: WM307.breakShots.min, max: WM307.breakShots.max },
    { id: 'WM-307', label: 'goals from breaks per match', metric: 'breakGoalsPerMatch', min: WM307.breakGoals.min, max: WM307.breakGoals.max },
    { id: 'WM-307', label: 'breaks\' conversion over all shots\' conversion', metric: 'breakConversionRatio', min: WM307.breakRatio.min, max: WM307.breakRatio.max },
    { id: 'WM-307', label: 'one-on-ones per match', metric: 'oneOnOnesPerMatch', min: WM307.oneOnOnes.min, max: WM307.oneOnOnes.max },
    { id: 'WM-307', label: 'one-on-ones scored', metric: 'oneOnOneScored', min: WM307.oneOnOneScored.min, max: WM307.oneOnOneScored.max },
    { id: 'WM-307', label: 'goalkeepers gone round per match', metric: 'roundsPerMatch', min: WM307.rounds.min, max: WM307.rounds.max },
  ]
}

/**
 * WM-138's bands of the Liga Secunda in season 1 (WORLD=1), each on every Liga Secunda's mean over the seeds; the Liga Prima keeps
 * SEASON_BANDS. All are judged; WM-66's most chosen formation (DEC-74, DEC-76).
 */
export const SECUNDA_BANDS: readonly (Band & { judged: boolean })[] = ([
  { id: 'WM-138', label: 'goals per match', metric: 'goalsPerMatch', min: WM138.goals.min, max: WM138.goals.max },
  { id: 'WM-138', label: 'home wins', metric: 'homeShare', min: pct(WM138.homePct.min), max: pct(WM138.homePct.max) },
  { id: 'WM-138', label: 'draws', metric: 'drawShare', min: pct(WM138.drawPct.min), max: pct(WM138.drawPct.max) },
  { id: 'WM-138', label: 'away wins', metric: 'awayShare', min: pct(WM138.awayPct.min), max: pct(WM138.awayPct.max) },
  { id: 'WM-138', label: '0-0', metric: 'nilShare', min: pct(WM138.nilPct.min), max: pct(WM138.nilPct.max) },
  { id: 'WM-138', label: 'champion points', metric: 'championPoints', min: WM138.champion.min, max: WM138.champion.max },
  { id: 'WM-138', label: '20th-place points', metric: 'lastPoints', min: WM138.last.min, max: WM138.last.max },
  { id: 'WM-138', label: 'Spearman correlation of matchday-1 strength and points', metric: 'spearman', min: WM138.spearman.min, max: WM138.spearman.max },
  { id: 'WM-138', label: 'matchdays lost per club', metric: 'lostPerClub', min: WM65.lost.min, max: WM65.lost.max },
  { id: 'WM-138', label: 'injuries per club', metric: 'injuriesPerClub', min: WM65.injuries.min, max: WM65.injuries.max },
  { id: 'WM-138', label: 'injuries of 5 matchdays or more', metric: 'longInjuryShare', min: pct(WM65.longPct.min), max: pct(WM65.longPct.max) },
  { id: 'WM-138', label: 'most chosen formation', metric: 'formationMaxShare', min: 0, max: pct(WM66.maxPct) },
] as Band[]).map((b) => ({ ...b, judged: true }))

/**
 * WM-231 (DEC-76) over the AI club-seasons with a manager at matchday 1, pooled over the fixture's seasons or over every division-season
 * of the world: the share on his formation, judged in both, under or at 100%; the slope of young starts on his developing and
 * the slope of points less expected points on his motivating, each in standard errors, judged in the world and printed in the fixture;
 * the gain on his formation, judged where some club-season is off it.
 */
export const COACH_ATTRIBUTE_BANDS: readonly (Band & { judgedInFixture: boolean; judgedInWorld: boolean })[] = [
  { id: 'WM-231', label: "AI club-seasons on their manager's preferred formation at matchday 1", metric: 'coachOnShare', min: pct(WM231.onMin), max: pct(WM231.onMax), judgedInFixture: true, judgedInWorld: true },
  { id: 'WM-231', label: "slope of starts by clones aged 21 or less on the manager's developing, in standard errors", metric: 'developSlope', min: WM231.se, max: Infinity, judgedInFixture: false, judgedInWorld: true },
  { id: 'WM-231', label: "slope of points less expected points on the manager's motivating, in standard errors", metric: 'motivateSlope', min: WM231.se, max: Infinity, judgedInFixture: false, judgedInWorld: true },
  { id: 'WM-231', label: "points less expected points on the manager's formation less off it, in standard errors", metric: 'formationGain', min: WM231.se, max: Infinity, judgedInFixture: false, judgedInWorld: false },
]

/**
 * A long-run band: `season` bands read each season's mean over the runs, `run` bands the facts pooled over
 * every run. `lifecycle` bands hold without transfers; `market` bands, the economy's WM-117…WM-122 among
 * them, are judged once the market exists. A season band with `fromSeason` reads only the seasons from
 * that one on (WM-118 and WM-122: season 1 has no AI upgrades). In the four-league world a band with `tier` reads the
 * division-seasons of that tier alone (0 the Liga Prima, 1 the Liga Secunda), each season's mean over the runs and the tier's 4 divisions.
 */
export interface LongBand extends Band { scope: 'season' | 'run'; group: 'lifecycle' | 'market'; fromSeason?: number; tier?: 0 | 1 }

const season = (b: Band, group: LongBand['group'], fromSeason?: number): LongBand =>
  ({ ...b, scope: 'season', group, ...(fromSeason === undefined ? {} : { fromSeason }) })
const run = (b: Band, group: LongBand['group'] = 'lifecycle'): LongBand => ({ ...b, scope: 'run', group })
const identity = (label: string, metric: string): LongBand => run({ id: 'WM-150', label, metric, min: WM150.violations, max: WM150.violations })

export const LONG_BANDS: readonly LongBand[] = [
  season({ id: 'WM-50', label: 'top-3 share of top 50', metric: 'talentTop3', min: pct(WM50.sharePct.min), max: pct(WM50.sharePct.max) }, 'market'),
  season({ id: 'WM-67', label: 'league strength', metric: 'leagueStrength', min: WM67.strength.min, max: WM67.strength.max }, 'market'),
  season({ id: 'WM-67', label: 'mean age', metric: 'meanAge', min: WM67.age.min, max: WM67.age.max }, 'lifecycle'),
  season({ id: 'WM-67', label: 'smallest squad', metric: 'minSquad', min: WM67.squad.min, max: Infinity }, 'lifecycle'),
  season({ id: 'WM-67', label: 'largest squad', metric: 'maxSquad', min: -Infinity, max: WM67.squad.max }, 'lifecycle'),
  run({ id: 'WM-77', label: 'development spread', metric: 'devSpread', min: pct(WM77.gapPts.min), max: pct(WM77.gapPts.max) }),
  run({ id: 'WM-81', label: 'veteran workload', metric: 'veteranRatio', min: pct(WM81.ratioPct.min), max: pct(WM81.ratioPct.max) }),
  run({ id: 'WM-82', label: 'fatigue cost', metric: 'fatigueCost', min: pct(WM82.costPct.min), max: pct(WM82.costPct.max) }),
  season({ id: 'WM-115', label: 'goals per match', metric: 'goalsPerMatch', min: WM59.min, max: WM59.max }, 'market'),
  season({ id: 'WM-115', label: 'home wins', metric: 'homeShare', min: pct(WM60.homePct.min), max: pct(WM60.homePct.max) }, 'market'),
  season({ id: 'WM-115', label: 'draws', metric: 'drawShare', min: pct(WM115.drawPctMin), max: pct(WM60.drawPct.max) }, 'market'), // floor DEC-72
  season({ id: 'WM-115', label: 'away wins', metric: 'awayShare', min: pct(WM60.awayPct.min), max: pct(WM60.awayPct.max) }, 'market'),
  season({ id: 'WM-115', label: 'champion points', metric: 'championPoints', min: WM115.championMin, max: WM62.max }, 'market'), // floor DEC-72
  season({ id: 'WM-115', label: '20th-place points', metric: 'lastPoints', min: WM63.min, max: WM63.max }, 'market'),
  season({ id: 'WM-116', label: 'club strength sd', metric: 'strengthSd', min: WM17.min, max: WM17.max }, 'market'),
  season({ id: 'WM-117', label: 'league wages / revenue', metric: 'wageRevenue', min: pct(WM117.wagePct.min), max: pct(WM117.wagePct.max) }, 'market'),
  season({ id: 'WM-118', label: 'signings per club', metric: 'signings', min: WM118.signings.min, max: WM118.signings.max }, 'market', WM118.fromSeason),
  season({ id: 'WM-118', label: 'AI-to-AI share of purchases', metric: 'aiShare', min: pct(WM118.aiPct.min), max: pct(WM118.aiPct.max) }, 'market', WM118.fromSeason),
  run({ id: 'WM-119', label: 'longest run of matchdays below Cr 0, one club', metric: 'negativeRun', min: -Infinity, max: WM119.negativeMatchdays }, 'market'),
  run({ id: 'WM-241', label: 'longest run of matchdays below −Cr 10.0M without a sale, one club', metric: 'debtRun', min: -Infinity, max: WM241.matchdays + WM241.window }, 'market'),
  season({ id: 'WM-119', label: 'richest club revenue / median', metric: 'revenueTop', min: -Infinity, max: WM119.revenueRatio }, 'market'),
  season({ id: 'WM-120', label: 'popularity sd', metric: 'popularitySd', min: WM120.sd.min, max: WM120.sd.max }, 'market'),
  season({ id: 'WM-121', label: 'corr(ln M, ln V*)', metric: 'valueCorr', min: WM121.corr, max: Infinity }, 'market'),
  season({ id: 'WM-121', label: 'median |M / V* − 1|', metric: 'valueDev', min: pct(WM121.devPct.min), max: pct(WM121.devPct.max) }, 'market'),
  season({ id: 'WM-122', label: 'expiries per club', metric: 'expiries', min: WM122.expiries.min, max: WM122.expiries.max }, 'market', WM122.fromSeason),
  season({ id: 'WM-122', label: 'free agents at the summer window', metric: 'freeAgents', min: WM122.freeAgents.min, max: WM122.freeAgents.max }, 'market', WM122.fromSeason),
  run({ id: 'WM-235', label: 'most valuable clone at a season end, Cr M, lowest season', metric: 'valueTopLow', min: WM235.topLowM, max: Infinity }, 'market'),
  run({ id: 'WM-235', label: 'most valuable clone at a season end, Cr M, highest season', metric: 'valueTopHigh', min: -Infinity, max: WM235.topHighM }, 'market'),
  identity('repeated names', 'repeatedNames'),
  identity('repeated code and generation', 'repeatedCodes'),
  identity('DNA with two living clones', 'twoLiving'),
  identity('repeated shirts in a club', 'shirtClashes'),
  identity('shirts outside 1–99 or held with no club', 'shirtOutside'),
]

/** The cup bands of the four-league world (WORLD=1), read over every season of the run pooled and judged: WM-140 and WM-141. */
export interface CupBand extends Band { judged: boolean }
export const CUP_BANDS: readonly CupBand[] = [
  { id: 'WM-140', label: 'Liga Secunda wins of its league-cup ties against the Liga Prima', metric: 'secundaTieShare', min: pct(WM140.secundaPct.min), max: pct(WM140.secundaPct.max), judged: true },
  { id: 'WM-140', label: 'Calix Victorum titles of the most successful league', metric: 'victorumTopLeague', min: 0, max: pct(WM140.titlePct), judged: true },
  { id: 'WM-140', label: 'Calix Bellatorum titles of the most successful league', metric: 'bellatorumTopLeague', min: 0, max: pct(WM140.titlePct), judged: true },
  { id: 'WM-141', label: 'match dates started by the continental clubs\' matchday-1 starters aged 24–29', metric: 'primeStartShare', min: pct(WM141.startPct.min), max: pct(WM141.startPct.max), judged: true },
]

/**
 * The coach bands in the four-league world, on the coach facts of every seed at New Career (CoachFacts, coachMetrics): WM-225's
 * invariants of the coach draw and WM-137's free legends of each role after the season-1 draft. All are judged.
 */
export const COACH_BANDS: readonly Band[] = [
  { id: 'WM-225', label: 'coach clones, fewest', metric: 'coachesMin', min: WM222.coaches, max: WM222.coaches },
  { id: 'WM-225', label: 'coach clones, most', metric: 'coachesMax', min: WM222.coaches, max: WM222.coaches },
  { id: 'WM-225', label: 'AI clubs without a manager, most', metric: 'benchlessMax', min: 0, max: 0 },
  { id: 'WM-225', label: 'stars of the weakest Liga Prima manager less the strongest Liga Secunda one, lowest', metric: 'tierGapMin', min: 0, max: Infinity },
  { id: 'WM-225', label: 'stars of the weakest manager less the strongest free coach, lowest', metric: 'freeGapMin', min: 0, max: Infinity },
  { id: 'WM-225', label: 'youngest coach', metric: 'ageMin', min: WM222.minAge, max: WM222.maxAge },
  { id: 'WM-225', label: 'oldest coach', metric: 'ageMax', min: WM222.minAge, max: WM222.maxAge },
  ...freeDnaBands(),
]

// WM-225's coach DNA and WM-137's legends of each role with no living clone, player or coach, and not cooling down: the lowest
// share; `coach` and `legends` say where the long runs read them.
function freeDnaBands(coach = '', legends = ''): Band[] {
  const roles = [['P', 'goalkeepers'], ['D', 'defenders'], ['M', 'midfielders'], ['F', 'forwards']] as const
  return [
    { id: 'WM-225', label: `coach DNA free${coach}, lowest`, metric: 'coachDnaFreeMin', min: pct(WM225.minPct), max: 1 },
    ...roles.map(([r, name]): Band => ({ id: 'WM-137', label: `${name}' DNA free${legends}, lowest`, metric: `dnaFree${r}Min`, min: pct(WM137.minPct), max: 1 })),
  ]
}

/**
 * The coach bands of the long four-league runs (`--long --world`), pooled over the runs: WM-225 on the coach facts of every matchday 1
 * and the coach retirements of every rollover, WM-137 at the season-1 draft and at every youth draw, where its rule reads it
 * (intakePool). They are appended to LONG_BANDS in the world.
 */
export const WORLD_LONG_BANDS: readonly LongBand[] = [
  ...COACH_BANDS.filter((b) => ['coachesMin', 'coachesMax', 'benchlessMax'].includes(b.metric)),
  ...freeDnaBands(' at matchday 1', ' at the season-1 draft and the youth draws'),
  { id: 'WM-225', label: 'coach retirements less the table\'s expectation, in standard deviations', metric: 'retiredSd', min: -WM225.retiredSd, max: WM225.retiredSd },
].map((b) => run(b))

export const TIER_NAMES = ['Liga Prima', 'Liga Secunda'] as const

/**
 * WM-287: the long-run board bands of the four-league world (`--long --world`), pooled over the runs. The
 * in-season sackings per club and season of each tier, their timing and place, the relegated and leaving clubs sacked
 * during the season, the tenure of managers sacked from season 6, and the season-end review's sackings of each tier
 * reported with no limit.
 */
export const BOARD_LONG_BANDS: readonly LongBand[] = [
  run({ id: 'WM-287', label: 'in-season sackings per club and season, Liga Prima', metric: 'boardRatePrima', min: WM287.primaRate[0], max: WM287.primaRate[1] }),
  run({ id: 'WM-287', label: 'in-season sackings per club and season, Liga Secunda', metric: 'boardRateSecunda', min: WM287.secundaRate[0], max: WM287.secundaRate[1] }),
  run({ id: 'WM-287', label: 'in-season sackings after a matchday of the first half (1–19)', metric: 'boardFirstHalf', min: WM287.firstHalf[0], max: WM287.firstHalf[1] }),
  run({ id: 'WM-287', label: 'in-season sackings with the club 14th–20th', metric: 'boardLastThird', min: WM287.lastThird[0], max: WM287.lastThird[1] }),
  run({ id: 'WM-287', label: 'Liga Prima clubs finishing 18th–20th with an in-season sacking', metric: 'boardBottomPrima', min: WM287.relegatedPrima[0], max: WM287.relegatedPrima[1] }),
  run({ id: 'WM-287', label: 'Liga Secunda clubs finishing 18th–20th with an in-season sacking', metric: 'boardBottomSecunda', min: WM287.leavingSecunda[0], max: WM287.leavingSecunda[1] }),
  run({ id: 'WM-287', label: 'mean time at the club of the managers sacked from season 6, in seasons of 38 league matches', metric: 'boardTenure', min: WM287.tenure[0], max: WM287.tenure[1] }),
  run({ id: 'WM-287', label: 'review sackings per club and season, Liga Prima', metric: 'boardReviewPrima', min: 0, max: Infinity }),
  run({ id: 'WM-287', label: 'review sackings per club and season, Liga Secunda', metric: 'boardReviewSecunda', min: 0, max: Infinity }),
]

// DEC-73: the limits of WM-115 and WM-116 that differ in the world's long run, for each tier; WM-115's
// champion points and WM-122's expiries too. The band's other limit stays.
const worldLimits = (t: 0 | 1): Partial<Record<string, Partial<Pick<Band, 'min' | 'max'>>>> => ({
  goalsPerMatch: { max: WM115.world[t].goalsMax }, drawShare: { min: pct(WM115.world[t].drawPctMin) }, awayShare: { max: pct(WM115.world[t].awayPctMax) },
  championPoints: { min: WM115.world[t].championMin }, strengthSd: { max: WM116.world[t].sdMax }, expiries: { min: WM122.world.expiriesMin },
})

// A season band of LONG_BANDS for one tier of the world: WM-143's popularity bounds in place of WM-120's, WM-142's wages in a
// Liga Secunda in place of WM-117's (DEC-28), and DEC-73's limits of WM-115 and WM-116.
function tierBand(b: LongBand, t: 0 | 1): LongBand {
  const label = `${b.label}, ${TIER_NAMES[t]}`
  if (b.metric === 'popularitySd') return { ...b, id: 'WM-143', label, min: WM143.sd[t].min, max: WM143.sd[t].max, fromSeason: WM143.fromSeason, tier: t }
  if (b.metric === 'wageRevenue' && t === 1) return { ...b, id: 'WM-142', label, min: pct(WM142.wagePct.min), max: pct(WM142.wagePct.max), tier: t }
  return { ...b, label, ...worldLimits(t)[b.metric], tier: t }
}

/**
 * The long-run table of the four-league world (`--long --world`): every season band of LONG_BANDS for the Liga Prima and for
 * the Liga Secunda (tierBand), but WM-118's AI-to-AI share, which WM-143 reads over the world's purchases, and WM-122's free agents,
 * one pool for the world; WM-142's revenue ratio of each league's tiers; LONG_BANDS' run bands over every club of the world; WM-126's
 * lowest season mean of a league's gap at matchday 1; WM-139's promotions and entries, seasons 2 on pooled; WM-140 and WM-141 over
 * every season's cups; the coach bands (WORLD_LONG_BANDS) and WM-287's board bands (BOARD_LONG_BANDS).
 */
export const WORLD_LONG_TABLE: readonly LongBand[] = [
  ...([0, 1] as const).flatMap((t) => LONG_BANDS.filter((b) => b.scope === 'season' && b.metric !== 'aiShare' && b.metric !== 'freeAgents').map((b) => tierBand(b, t))),
  LONG_BANDS.find((b) => b.metric === 'freeAgents')!,
  season({ id: 'WM-143', label: 'AI-to-AI share of the world\'s purchases', metric: 'worldAiShare', min: pct(WM143.aiPct.min), max: pct(WM143.aiPct.max) }, 'market', WM143.fromSeason),
  { ...season({ id: 'WM-142', label: 'median Liga Prima revenue / median Liga Secunda revenue', metric: 'revenueRatio', min: WM142.revenueRatio.min, max: WM142.revenueRatio.max }, 'market'), tier: 0 },
  ...LONG_BANDS.filter((b) => b.scope === 'run'),
  run({ id: 'WM-126', label: 'Liga Prima level above its Liga Secunda at matchday 1, lowest season mean of a league', metric: 'lowestGap', min: 1e-9, max: Infinity }),
  run({ id: 'WM-139', label: 'promoted clubs relegated after their first Liga Prima season', metric: 'promotedRelegated', min: pct(WM139.relegatedPct.min), max: pct(WM139.relegatedPct.max) }),
  run({ id: 'WM-139', label: 'promoted clubs\' mean place in their first Liga Prima season', metric: 'promotedPlace', min: WM139.place.min, max: WM139.place.max }),
  run({ id: 'WM-139', label: 'entering clubs leaving after their first season', metric: 'enteredLeaving', min: 0, max: pct(WM139.leavingPct) }),
  ...CUP_BANDS.map(({ judged: _, ...b }) => run(b)),
  ...WORLD_LONG_BANDS,
  ...BOARD_LONG_BANDS,
]

/** WM-58, the slider mode (§9.16): a value's mean change in points per game against neutral, and the share of club-seasons it is the best choice for. */
export const SLIDER_BANDS: readonly [Band, Band] = [
  { id: 'WM-58', label: 'mean change in points per game against neutral', metric: 'ppgChange', min: -WM58.ppg, max: WM58.ppg },
  { id: 'WM-58', label: 'share of club-seasons it is the best choice for', metric: 'bestShare', min: 0, max: pct(WM58.maxPct) },
]

/** WM-164's two judged rows in the tactics mode: the placement's mean gain a season, and each formation's best-choice share. */
export const TACTICS_BANDS: readonly [Band, Band] = [
  { id: 'WM-164', label: 'points a season gained by placing clones per opponent', metric: 'gain', min: WM164.min, max: WM164.max },
  { id: 'WM-164', label: 'share of club-seasons it is the best formation for', metric: 'bestShare', min: 0, max: pct(WM164.maxPct) },
]

/** WM-165 and WM-166 in the signal mode: the lowest-rated outfield starter's bad-day share at minute 60, the gain of replacing it. */
export const SIGNAL_BANDS: readonly Band[] = [
  { id: 'WM-165', label: 'lowest-rated outfield starter at minute 60 on a bad day', metric: 'lowBad', min: pct(WM165.min), max: pct(WM165.max) },
  { id: 'WM-165', label: 'any outfield starter at minute 60 on a bad day', metric: 'anyBad', min: -Infinity, max: Infinity },
  { id: 'WM-166', label: 'points a match gained by replacing it with an equal clone', metric: 'gain', min: WM166.min, max: WM166.max },
  { id: 'WM-166', label: 'points a match gained by replacing a random outfield starter', metric: 'randomGain', min: -Infinity, max: Infinity },
  { id: 'WM-166', label: 'its gain less a random outfield starter\'s', metric: 'gainOverRandom', min: 1e-9, max: Infinity },
]

export const inside = (value: number, band: Band): boolean => value >= band.min && value <= band.max

/** Each band against its metric; a band whose metric is missing is a harness error, never a pass. */
export function evaluate(metrics: Record<string, number>, bands: readonly Band[]): BandResult[] {
  return bands.map((band) => {
    const value = metrics[band.metric]
    if (typeof value !== 'number') throw new Error(`no metric ${band.metric} for ${band.id}`)
    return { ...band, value, pass: inside(value, band) }
  })
}

/** WM-248: a world's size as a band table reads it, its leagues and whether they keep their Liga Secunda. */
export interface BandSize { leagues: number; secunda: boolean }

// The figures that read a Liga Secunda: WM-126's gap, WM-139's promotions and entries, WM-140's cross-division ties, WM-142's
// revenue ratio, WM-225's managers' tier gap and WM-287's Liga Secunda board figures.
const SECUNDA_METRICS = new Set(['lowestGap', 'promotedRelegated', 'promotedPlace', 'enteredLeaving', 'secundaTieShare', 'revenueRatio', 'tierGapMin', 'boardRateSecunda', 'boardBottomSecunda', 'boardReviewSecunda'])

/** WM-140 (WM-248): the most successful league's share of a continental cup's titles, at most a fair share plus 35 points (60 % of four). */
export const titleShareMax = (leagues: number): number => 1 / leagues + pct(WM140.titlePct) - 1 / WM124.leagues

/**
 * WM-143 (WM-248): the AI-to-AI share of a world of `clubs` clubs. The share left to the user's purchases is about 2 / N
 * (WM-143's rationale), so each bound's distance from 100 % scales with 160 / N: 97.1–99.4 % for 160 clubs, 88.4–97.6 % for 40.
 */
export const aiShareBand = (clubs: number): { min: number; max: number } => ({
  min: 1 - (1 - pct(WM143.aiPct.min)) * (WM222.worldClubs / clubs),
  max: 1 - (1 - pct(WM143.aiPct.max)) * (WM222.worldClubs / clubs),
})

/**
 * WM-248: a band table on a world of `size`. WM-225's coach count scales with the world's clubs as WM-222 draws them
 * (200 for 160), WM-143's AI-to-AI share is aiShareBand, WM-140's title share is titleShareMax, and a world without Liga Secunda
 * has no band of a Liga Secunda, of its promotions or entries, or of a gap between the tiers: those are ruled out and returned
 * apart, to be printed. The four-league world's table comes back as it is.
 */
export function sizedBands<B extends Band & { tier?: 0 | 1 }>(bands: readonly B[], size: BandSize): { bands: B[]; ruledOut: B[] } {
  const clubs = size.leagues * (size.secunda ? WM125.clubs : WM125.division)
  const coaches = Math.round((WM222.coaches * clubs) / WM222.worldClubs)
  const ruledOut = size.secunda ? [] : bands.filter((b) => b.tier === 1 || SECUNDA_METRICS.has(b.metric))
  const kept = bands.filter((b) => !ruledOut.includes(b)).map((b) => {
    if (b.metric === 'coachesMin' || b.metric === 'coachesMax') return { ...b, min: coaches, max: coaches }
    if (b.metric === 'victorumTopLeague' || b.metric === 'bellatorumTopLeague') return { ...b, max: titleShareMax(size.leagues) }
    if (b.metric === 'worldAiShare') return { ...b, ...aiShareBand(clubs) }
    return b
  })
  return { bands: kept, ruledOut }
}
