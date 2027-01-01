// Public API of @football-reborn/engine (runtime-design §8), grown milestone by milestone.
export type { RuntimePack, RuntimePerson, RuntimePlayer } from '@football-reborn/contract'
export * from './constants.ts'
export { clubIdsOf } from './club-index.ts'
export { accordStep, bestOffer, belowLine, saleCandidates, saleOrderDecisions } from './accord.ts'   // WM-241 
export type { CloneId, ClubId, CoachId, DnaId, FixtureIndex, Season } from './ids.ts'
export type * from './types.ts'
export { ATTRS, ATTR_INDEX, CATEGORY_OF, CATEGORY_SLICE, clampByte } from './attrs.ts'
export { stream, type Rng } from './rng.ts'
export { canonicalJson, hash128 } from './hash.ts'
export { buildPackIndex, type PackIndex } from './pack-index.ts'
export { cloneFirstName, cloneZ, createClone, declineMultOf, fitnessZ, growthZ, longevityShiftOf, nameClone, nameCoach, primeShiftOf, professionalismZ } from './clone.ts'
export { WISE_ATTR, WISE_CATEGORIES, ageFactor, ageOf, currentAttributes, seasonPoint, spareDecline, wiseOf, type CurveShift } from './ageing.ts'
export { VISIBLE_CATEGORIES, categoryStars, categoryValue, expectedGrowth, projectedValues, visibleStars } from './visible.ts'
export { SLOTS, SLOT_INDEX, awkwardAt, awkwardSlots, learnedAfter, learningNeed, learnedLevel, learnsAt, levelValue, listedAt, proficiency, proficiencyBand, proficiencyFactor, proficiencyFactorOf, proficiencyFactorsInto, proficiencyValue, roleOfSlot, slotLine, slotSide, valueFactor } from './positions.ts'
export { PHASES, phaseRatings, slotRating, slotValue } from './strength.ts'
export { buildDerived, deriveClone, type CloneDerived, type Derived } from './derived.ts'
export { draftOnClock, draftOrder, draftStep, draftTiers, draftTurn, freeOfRole, roundRole, runDraft, startDraft, type DraftChoice, type DraftState } from './draft.ts'
export { chooseDraftPick, draftScore } from './ai/draft.ts'
export {
  FULL_WORLD, ROLES, addClone, addCoach, addExPlayers, areaClubLists, areaClubs, areaCount, areaOf, areaOfClub, blockedDna, coachesFor, createWorld, drawClubs, drawCoachDna, drawCoaches, drawIntakeDna, drawWorld, emptyWorld, exPlayerCandidates, fillSquads,
  freeAgents, heritagePct, heritageRank, managerOf, openEconomy, openingElevens, poolPerRole, readsOwnAreas, redrawSquad, samplePool, seedAcademy, seedFourLeagueWorld, seedWorld, worldFits, worldHash, worldShortfall, type WorldShape,
} from './world.ts'
export { assignShirts, classicNumbers, leaveTakers, setClub, signClone } from './shirts.ts'
export { endLoanCostK, lendClone, loansIn, loansOut, ownerOf, returnLoan, returnLoans } from './loans.ts'   // WM-270, WM-276; WM-92; WM-87
export {
  applyMatchLoad, conditionFactor, injuryConditionMult, inMatchFactor, inMatchLoad, liveFactor, lnFresh, matchFactor, matchFactorOf, pressingLoad, recoverHalfWeek,
  recoverMatchday, recoveryRate, winterBreak,
} from './fatigue.ts'
export {
  NEUTRAL_FIT, SLIDERS, fitSet, goalMultipliers, injuryMultiplier, matchTactics, pressLost, sliderFit, sliderMeans, squadMean, type FitSet, type Slider,
} from './tactics.ts'
export { aiMentality, aiTactics } from './ai/sliders.ts'
export { solveAssignment } from './hungarian.ts'
export { clubStrength, offence, resistance, teamPhases } from './strength.ts'
export { NO_MANAGERS, characteristicZ, coachFormation, coachFormations, coachStyle, coachTerm, eraFormations, formationCount, knowledgeTerm, knownFormations, managerTerms, profileFormations, managersOf, sideCoach, styleTerm, withCoach, youthBonus, type FormationProfile, type ManagerTerms, type Managers, type SideCoach } from './coach.ts'
export { DELEGATION_PARTS, delegatedParts, managerChooses, managerFormation, userPolicy, type ManagerMatch } from './delegation.ts'
export { reporting } from './manager-report.ts'
export { familiarityGain, familiarityOf, familiarityReader, familiarityTerm, familiarityWeight, fallFamiliarity, joinFamiliarity, playFamiliarity, seedFamiliarity, startFamiliarity, type Familiarity, type FamiliarityReader } from './familiarity.ts'
export { FIRST_CUP, FORMATION_IDS, FRIENDLY, LEAGUE, LINEUP_POLICIES, NEUTRAL_TACTICS, autoLineup, bestCaptains, bestLineup, bestTakers, cardKey, carryLineup, available, formationLineup, formationLineups, isLineupPolicy, isSuspended, lineupMeans, openingLineups, ruleOf, validateLineup, type LineupRule } from './lineup.ts'
export { againstOpponent, coverTerm, fixtureLineup, matchupWeight, shapeOf } from './opponent.ts'   // WM-255 
export {
  CAUSES, STAT_ROW, STATS, adaptDip, addedTime, advanceMatch, bestLeader, chainMeans, flexMult, halfRating, lineupCaptain, lineupTerm, matchKey, nextForm, openMatch, pickBench, benchOf, takersOf, taker,
  sideStats, statsAfter, styleKeep,
  type ChainMeans, type CompositeKey, type MatchCard, type MatchContext, type MatchGoal, type MatchInjury, type MatchObserver, type MatchSide, type MatchState, type MatchSub,
  type StatKey, type Takers,
  type ActionEnd, type MatchEvent, type MatchEventKind, type ShotKind, type StopCause, ev,
} from './chain.ts'
export {
  finishMatch, injure, injuryDuration, injuryProbability, matchInjuryLength, minuteStream, openStream, playMatch, settleMatch,
  advanceFollowed, finishFollowed, finishHalf, followMatch, lastMinute, matchOver, matchSheet, reached, setMatchTactics, stopFollowed, substituteClone, substitutionProblem,
  type FollowedMatch, type MatchSheet, type MatchStop,
} from './match.ts'
export type { EngineEvent, RevealLevel } from './events.ts'
export { momentsAt, newMoments, type Moment, type MomentKind } from './moments.ts'
export type { SponsorDeal } from './types.ts'
export {
  divisionOf, divisionPositions, divisionTier, fixtureList, hasSecunda, leagueArea, leagueDivisions, leagueOf, matchdayOf, roundRobin, schedule, seasonPositions, userDivision, userLeague,
} from './fixtures.ts'
export {
  WORLD_SIZES, areaClubCounts, clubsNeeded, coachesNeeded, defaultAreas, defaultSize, fillsAlone, generateWorld, playersNeeded, sizeChoices, sizeFits, sizeKey, sizeNeeds, sizesOf, withGenerated, generatedPartProblem,
  type GeneratedPart, type GeneratedWorld, type SizeNeeds,
} from './generate.ts'
export { advanceWatched, drawFriendlies, endSummerDay, friendliesDue, friendlyDaySteps, openSummerWindow, openWatch, playFriendlies, todaysFriendly, watchState } from './friendlies.ts'
export { drawOffers, offerDecisions } from './offers.ts'
export {
  arrive, benchAcceptChance, boardOf, boardsAfterMatchday, clubManager, cupObjective, expectedPoints, leagueObjective, levelReached, managerReputation,
  objectivePlace, reviewBoards, reviewChance, reviewDelta, sack, sackChance, recentShare, sackThreshold, setObjectives, startReputation, trophiesOf, updateReputations,
} from './board.ts'
export { benchRound } from './bench.ts'
export { goalsOver, orderTable, scorers, standings, tieOf, type TableMatch, type TieBreak, type TieOf } from './standings.ts'
export { NEWS_CAPS, lastPlayed, newspaperView, reviewIssue, archiveView, renewalPrompts } from './news.ts'
export { fillMatchday, lineupFillViews } from './lineup-fills.ts'   // WM-24
export { rumours, type Rumour } from './rumours.ts'
export { MOVE_ORDER, PRESS, RECORD_ORDER, SECTION_ORDER, afterCommand, collect, cupItems, issueDue, issueTag, publishIssue } from './press.ts'
export { CUPS, continentalPlaces, cupCompetition, cupDayMatch, cupGroupFixtures, leagueCupPlan, cupGroupTable, cupMeans, cupMatchesOn, cupOfCompetition, cupOrder, cupScorers, cupState, cupFinal, cupWinner, cupDatesOf, cupDateSteps, cupDateMatches, cupStage, drawCupDate, lastCupDate, lineupCompetition, nextCupDate, openCups, payCupDate, tieWinner, type CupDateMatch, type CupMatch, type NextCup } from './cups.ts'
export { applyDevelopment, matchExperience } from './development.ts'
export { matchdaySteps, matchdayLineups, newSeasonState, nextMatchday, openSession, playMatchday, startSeason, type FollowPoint } from './season.ts'
export { addCupGoals, nameOf, recordSeason, retireClone } from './history.ts'
export { allTimeScorers, finalTable, honourSeasons, titles, type HonourSeason, type HonourTableRow, type HonourTitle } from './honours.ts'
export {
  coachRetireProbability, discardUndrafted, enterSummary, entryDraft, fillBenches, intake, leagueIntake, plannedMoves, promoteRelegate, replaceLeavers, retireProbability, rollover, trophyPopularity,
  startYouthDraft, upkeep,
  youthDraftAdvance, youthOrder, youthTurn,
} from './lifecycle.ts'
export { aiUpkeep, emergencyChoice, emergencyNeed, emergencyRole, emergencySign, fieldEleven, marketBlocked, promoteAcademy, signAtDemand } from './ai/transfers.ts'
export {
  agreedScore, aiBid, aiOpen, aiPlan, aiTerms, askEstimate, askingBase, askingCut, askingPrice, bargainChance, bargainRatio, benchCover, benchGain, benchNeedHolds, buyAge, cloneScore, defaultAskingK, endChance, feeAnswer, firstWageOffer, floorFactor, halveGap, isListed, joinChance, lengthAsk, lengthReservation, limitBase, marketAgeFactor,
  listingRefusal, loanListingRefusal, marketDay, maxWage, moveParts, newScan, notForSaleFloorK, phi, placeAt, placeRefusal, preContractPick, raiseOffer, refuses, renewalsDue, reservationPrice, reservationWage, talksAllow, termsAnswer, unsettled,
  windowDayOf, windowFactor, wouldStart, yesChance, type BenchCover, type MarketDay, type OpenOptions, type Refusal, type Scan,
} from './ai/market.ts'
export { aiEndsLoan, aiLoanList, loanCounter, loanDepthPick, loanJoinChance, loanLevel, loanPick, loanReservePick, loanScore, onLoanList, ownerYes, type LoanPickResult, type LoanProbe } from './ai/loans.ts'   // WM-272…WM-275
export { loanStanding, type LoanStandingKind } from './ai/loan-standing.ts'   // WM-274, WM-275
export {
  aiOpenFor, aiRenewals, askingBidFactor, checkNegotiationCommand, completeDeal, dayBargains, inTalks, kindOf, marketCounts, marketWindow, renewalEnded, answerDraw, loanAnswerDraw, negotiationDraws, negotiationReplies,
  seasonTaste, valueView, negotiations, openNegotiation, openLoan, placeFree, replacementFor, settlePlaces, stepNegotiation, windowDay,
  matchdayTalks, openWindowTransfers, purchaseJoins, userBidsOpen,
  aiLoanFor, aiPreContractFor, preContractable, preContractEnded, preContractPeriod, preContractTime, renewable,   // WM-253, WM-275
} from './negotiation.ts'
export { arrivalWagesK, committedK, dueAt, joinsWindow, pendingArrivals, pendingDepartures, pendingOf, pendingTransfers, preContractCrowd } from './pending.ts'   // WM-245
export {
  attendanceOf, capacityOf, commercialShareK, divisionEconomy, earnK, expectAfterMoves, finalTables, matchAttendance, newClub, newLedger, openFinances, openLedgers, payCupTickets, payFee, payMatchday, payMerit, payRelease,
  popularityWeight, reserveK, revenueK, seasonOneRevenueK, startBudgetK, startPopularity, ticketForm, wageBillK, wagePartK, wageRoomK, weightedHeritage,
} from './finance.ts'
export { enterSponsor, openSponsors, paySponsorBonuses, renewSponsors, sponsorFeeK } from './sponsors.ts'
export {
  academyContract, ambitionZ, contractAtDemand, demand, endLoanKeepsSquad, expireContract, expireContracts, fairWage, matchdaysLeftAtRollover, newsItem, publishNews, preferredYears, releaseClone, releaseCost, releaseKeepsSquad, releaseQuote, saleKeepsSquad, userRelease,
  scaleToRoom, seasonOneContracts, seasonOneYears,
} from './contracts.ts'
export { afterMatch, popularityFactor, seasonEndPopularity, signingGain, startingPopularity } from './popularity.ts'
export { applyDuePopularity, markPopularityStart, matchPopularitySteps, moveClubPopularity, recentrePopularity } from './club-popularity.ts'
export { poissonOdds, resultOdds } from './odds.ts'
export { fundamentalValue, matchdayStep, openValue, valueAgeMult, valueStep, windowStep } from './valuation.ts'
export { careerWorld, createCareer, nextStep, pendingDecisions, squadProblems, targetReached, userMatchNext } from './career.ts'
export { autopilotStep } from './autopilot.ts'
export { coachListView, managerNameView, worldDrawView, worldSizesView } from './new-career.ts'
export { appointUserManager, firstNameError, freeCoaches, nextUserManager, retireChanceAt, retireUserManager, userCoachFirstName, userManagerFor, userManagerFormations } from './user-manager.ts'
export { SQUAD_SORT_KEYS, applyCommand, runQuery, type MarketFilter, type Query, type QueryResult, type QueryView, type SquadFilter, type SquadSort, type SquadSortKey } from './api.ts'
export { takePacking } from './queries.ts'   // the date's packed reports, as match-record gives them
export { ALMANAC_ROWS, ALMANAC_TEXT_MAX, foldName, legendCareerView, userSeasonsView } from './almanac.ts'
export { FORBIDDEN_KEYS, VIEW_KEYS, assertViewShape, eventView, eventViews, phaseView, type ViewKind } from './views.ts'
export type * from './views.ts'
export type * from './match-view.ts'
export { trendOf } from './match-view.ts'
export { replay } from './replay.ts'
export { ENGINE_VERSION, decodeWorld, encodeWorld, type CloneJson, type WorldJson } from './codec.ts'
export { MOVE_KINDS, closeSeasonNews, moveOf, movesOf, recordMove, type CloneMove, type SeasonNews } from './transfer-record.ts'
export { validateWorld, type WorldError, type WorldErrorCode } from './validate-world.ts'
export { afterRollover, harnessAnswer, harnessCareer, harnessUserClub, harnessUserCoach, passDeadline } from './harness-policy.ts'
