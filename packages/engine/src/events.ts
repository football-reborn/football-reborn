// Engine events (runtime-design §8.5): ids and match facts only, never ability values; later
// milestones add theirs.
import type { StopCause } from './chain.ts'
import type { CloneId, ClubId, CoachId, DnaId, FixtureIndex, Season } from './ids.ts'
import type { Moment } from './moments.ts'
import type { Competition, CupId, Decision, DivisionId, LeagueId, Phase, SackReason, Stars, TransferNews, VisibleCategory } from './types.ts'

/** DEC-37: the reveal's level after the user takes a legend of stature 6, 6.5 or 7. */
export type RevealLevel = 1 | 2 | 3

export type EngineEvent =
  | { type: 'phase-changed'; phase: Phase }
  | { type: 'decision-required'; decision: Decision }
  | { type: 'season-ended'; season: Season; championId: ClubId }   // the champion of the user's division
  // round and pick within it from 0 (WM-16); reveal (DEC-37): 1, 2 or 3 on the user's own pick, by Pick or Auto-pick, of a
  // legend of stature 6, 6.5 or 7, null on any other pick, Auto-complete's included
  | { type: 'draft-picked'; cloneId: CloneId; clubId: ClubId; round: number; pick: number; reveal: RevealLevel | null }
  | { type: 'squad-redrawn'; clubId: ClubId; cloneIds: CloneId[] }   // WM-220: the user's 18 as they came, the ex-players first
  | { type: 'matchday-played'; season: Season; matchday: number; division: DivisionId; fixtures: FixtureIndex[] }   // one per division
  | { type: 'match-opened'; competition: Competition; fixture: FixtureIndex }   // the user's match at kick-off
  | { type: 'match-stopped'; competition: Competition; fixture: FixtureIndex; minute: number; plus: number; cause: StopCause; cloneId: CloneId | null }   // WM-160
  | { type: 'match-ended'; competition: Competition; fixture: FixtureIndex }   // the followed match is over; its date's results follow
  | { type: 'injury'; cloneId: CloneId; clubId: ClubId; matchdays: number; cause: 'match' | 'training' }
  | { type: 'friendly-played'; season: Season; day: number; opponentId: ClubId; home: boolean }   // WM-214: the result is in the season's friendlies
  | { type: 'cup-result'; cup: CupId; date: number }   // WM-131: the cup played its date after league matchday `date`; the results are in its CupState
  | { type: 'moment'; moment: Moment }   // a moment of the user's club decided on this league matchday (title, promotion, a continental place, relegation, a cup won)
  | { type: 'stars-changed'; cloneId: CloneId; clubId: ClubId | null; category: VisibleCategory; from: Stars; to: Stars }
  | { type: 'clone-retired'; cloneId: CloneId; dnaId: DnaId; returnsSeason: Season }
  | { type: 'youth-drafted'; cloneId: CloneId; clubId: ClubId; round: number; pick: number }
  | { type: 'promoted' | 'relegated'; clubId: ClubId; league: LeagueId }   // WM-127, at the rollover
  | { type: 'club-left' | 'club-entered'; clubId: ClubId; league: LeagueId }   // WM-128, at the rollover; an entering club's id is its pack id
  | { type: 'user-sacked'; clubId?: ClubId; matchday?: number | null; reasons?: SackReason[] }   // WM-134: the user's club left the world at the rollover; WM-286 adds the mid-season sacking's club, matchday and reasons
  | { type: 'manager-sacked'; clubId: ClubId; coachId: CoachId | null; matchday: number | null; reasons: SackReason[] }   // WM-282, WM-283, WM-286
  | { type: 'board-worried'; clubId: ClubId }   // WM-286: the user's board first falls under T + 20 this season
  | { type: 'job-offer'; offerId: number }   // WM-134, WM-135: an offer opened; the offer is in world.noClub
  | { type: 'entry-drafted'; cloneId: CloneId; clubId: ClubId; round: number; pick: number }   // WM-128: the snake's pass and the place in it, from 0
  | { type: 'coach-retired'; coachId: CoachId; dnaId: DnaId; clubId: ClubId | null; returnsSeason: Season }   // WM-223, at the rollover
  | { type: 'coach-freed'; coachId: CoachId; clubId: ClubId }   // WM-224: his club left the world, or the user took its bench
  | { type: 'coach-appointed'; coachId: CoachId; clubId: ClubId }   // WM-224, WM-285: an empty bench took a free coach in a bench round
  | { type: 'user-manager-retired'; coachId: number; dnaId: DnaId; returnsSeason: Season }   // WM-233: the user's manager retired at the rollover
  | { type: 'user-manager-chosen'; coachId: number; dnaId: DnaId }   // WM-233: the user's next manager, the clone of pack coach coachId
  // WM-113: every purchase, free-agent signing, renewal, release, expiry, upkeep signing and discard; G367: `arrival` marks the
  // item of a later-joining deal when its clone reaches his buyer (a pre-agreement or pre-contract moving at the window or rollover)
  | { type: 'transfer-news'; item: TransferNews; arrival?: true }
  | { type: 'negotiation-updated'; negotiationId: number; status: 'opened' | 'countered' | 'agreed-fee' | 'agreed-loan' | 'waiting' | 'completed' | 'closed' }   // ids only (§10); waiting
  | { type: 'attendance'; fixture: FixtureIndex; clubId: ClubId; attendance: number; capacity: number }   // WM-101: the user's club's home league match, its spectators and seats
  | { type: 'issue-published'; season: Season; number: number }   // the newspaper published its issue `number` of the season (§12.9)
  | { type: 'merit-paid'; clubId: ClubId; amountK: number }   // WM-100: on entering the summary, before running costs
  // WM-241: the Accord's sale order issued, lifted (the budget back above the line) or ended by its sale of `cloneId` to `buyerId`
  | { type: 'sale-order'; clubId: ClubId; stage: 'issued' | 'lifted' | 'sold'; matchdays: number; cloneId: CloneId | null; buyerId: ClubId | null; feeK: number }
  | { type: 'sponsor-signed'; clubId: ClubId; brand: number; feeK: number; until: Season; renewal: boolean }   // WM-239: at the rollover; renewal false for an entering club
  | { type: 'sponsor-bonus'; clubId: ClubId; amountK: number; trophies: number }   // WM-239: on entering the summary, before running costs
