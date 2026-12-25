// loans (WM-270, WM-276, WM-87). The rows live in loans-rows.ts, shared with specs/adapters/loans.ts.
import { test } from 'node:test'

import { loan001, loan002, loan003, loan004, loan005, loan006, loan007, loan008, loan009, loan010, loan011, loan012, loan013, loan014, loan015, loan016, loan017, loan018, loan019, loan020, loan021, loan022, loan023, loan024, loan025, loan026, loan027, loan028, loan029, loan030, loan031, loan032, loan033, loan034, loan035, loan036, loan037, loan038, loan040, loan041 } from './loans-rows.ts'

test('LOAN-001: a loan signs the clone at the borrower, splits his wage, and the next season\'s bill stays at his owner', loan001)
test('LOAN-002: at the rollover the loan ends, the clone returns to his owner, and the loan-return is a move before expiry', loan002)
test('LOAN-003: the record keeps a loan and its return as 8-value moves, and the world checks a loan and its listing', loan003)

test('LOAN-004: a loan opening is checked in WM-271\'s order, refusing each reason without moving the session', loan004)
test('LOAN-005: the owner agrees and the clone joins, completing a loan at the offered share with its news and answer items', loan005)
test('LOAN-006: the owner counters, the user offers again or accepts, and after the third offer the owner ends the talks', loan006)
test('LOAN-007: the owner ends the talks between p and the end bar, and the clone refuses a move to a less popular club', loan007)
test('LOAN-008: the user as owner lists a clone, answers an AI loan offer, counters and completes or walks away, or sees it fall through', loan008)
test('LOAN-009: a loan blocks other talks on-loan, set-loan-listed checks its own order, and the borrower\'s squad counts a loan out', loan009)
test('LOAN-010: ownerYes follows WM-272\'s table, loanJoinChance WM-273\'s rates, aiLoanList WM-274\'s conditions, and the deadline closes a loan', loan010)

test('LOAN-011: loanPick chooses an AI club\'s loan by need, gain, join chance and share, and respects talks, squad size and an ended pair', loan011)
test('LOAN-012: in the window AI clubs open at most one loan a day, beside a purchase only one for a young reserve, and loans complete at the borrower', loan012)
test('LOAN-013: a loanee is left out of sale candidates and renewals due, loanPick never picks him, and his talks mark is on-loan', loan013)
test('LOAN-014: the loans query, card marks, counters, negotiation view and completed loan answer and transfer item carry the loan fields', loan014)
test('LOAN-015: young clones stay on AI loan lists on any contract or youth agreement, and academy checks follow age alone', loan015)
test('LOAN-016: an AI club short of a role by depth picks the best D on a loan list, unless a pending arrival, talk or loan out fills it', loan016)
test('LOAN-017: a loanee\'s card at the borrower quotes no release cost while the user\'s own clone\'s card does', loan017)
test('LOAN-018: an AI club lists an older unused non-starter for loan, but not a bench cover', loan018)
test('LOAN-019: the card\'s loanOffer of another club\'s clone carries the refusal a loan ask would get now', loan019)
test('LOAN-020: a listed clone reads no place term at his owner in the owner\'s answer and in his loan score and join chance', loan020)
test('LOAN-021: an AI club\'s listed bench cover reads no place term at his owner, while a non-listed starter still reads his place', loan021)

test('LOAN-022: in the summer window the borrower ends the loan, pays the owner the rest of its share and the clone returns with a shirt', loan022)
test('LOAN-023: after matchday 10 the borrower pays 28 matchdays\' share, and the owner then pays the whole wage each matchday', loan023)
test('LOAN-024: the cost counts the league matchdays left to pay in each phase and share', loan024)
test('LOAN-025: end-loan refuses in order, including the borrower\'s squad minimums and budget, and the card carries the refusal', loan025)
test('LOAN-026: at share 0 ending costs nothing and is allowed below zero, and a budget equal to the cost leaves zero', loan026)
test('LOAN-027: the borrower\'s purchase talks for his loanee go on after the early return and the purchase completes next summer', loan027)

test('LOAN-028: an unused loanee of an AI borrower returns on winter day 1 with its payment and its news', loan028)
test('LOAN-029: an AI borrower keeps a loanee who starts or is a bench cover', loan029)
test('LOAN-030: an AI borrower keeps a loanee at 21 clones, without the money, or wanted by an open or agreed purchase, and rechecks the count after each return', loan030)
test('LOAN-031: an AI borrower ends no loan on a summer day or winter day 2, the user hears of his own loanee\'s return, and the autopilot\'s user club keeps its loan', loan031)
test('LOAN-032: the autopilot\'s report lists loan talks as loan-out lines and the newspaper carries their share', loan032)
test('LOAN-033: the loan-standing query says how a listed clone stands, by the AI clubs\' own loan conditions', loan033)
test('LOAN-034: several clubs hold loan and purchase talks for one clone, at most 3 AI loan talks, one talk a club, none beside a deal agreed', loan034)
test('LOAN-035: the first deal agreed ends the other talks lent or sold, a refusal leaves them open, and an AI owner answers the oldest first', loan035)
test('LOAN-036: a club takes a young first reserve for his role, none with 4 loanees, and 3 AI clubs at most ask for a clone in a window', loan036)
test('LOAN-037: an AI club lists its strongest non-starters, at most the limit with the clones it has lent; the user\'s own list has no limit', loan037)
test('LOAN-038: the user\'s club\'s moves list loans and early loan returns with paidK, not a rollover return', loan038)
test('LOAN-040: a clone shown for loan stays for loan on the Market row and his card while the user or another club talks about him', loan040)
test('LOAN-041: a clone who joined this season may be listed for loan and lent once; lentSeason refuses him a second loan until the next season', loan041)
