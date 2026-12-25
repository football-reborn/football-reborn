// a clone who moved this season can be bought for next season; the borrower of a clone on loan can buy him for next summer (rows in next-season-rows.ts).
import { test } from 'node:test'

import { nxt001, nxt002, nxt003, nxt004, nxt005, nxt006, nxt007, nxt008, nxt009, nxt010 } from './next-season-rows.ts'

test('NXT-001: a purchase of a clone who moved this season opens in a window and joins next summer, marked next season', nxt001)
test('NXT-002: on matchday 18 a moved clone joins next summer marked next season while an ordinary deal joins this winter', nxt002)
test('NXT-003: an AI club does not try a moved clone in a window or on matchdays 1-19, and does on matchday 25', nxt003)
test('NXT-004: the loan and listing bars stay for a moved clone, its card\'s loan offer names the refusal, and its talks and bids are marked next season', nxt004)
test('NXT-005: the borrower buys his loanee from the owner for next summer, keeping the loan until the rollover', nxt005)
test('NXT-006: a borrower\'s loanee counts once in his squad at 32, 31 and 22 eligible clones', nxt006)
test('NXT-007: a loanee\'s pending purchase moves at next summer, lapses with a wrong seller, and returns to his owner after an open talk', nxt007)
test('NXT-008: an AI borrower tries its loanee on matchday 25, no other club tries a loaned clone, and the user sells his loanee to his borrower', nxt008)
test('NXT-009: a loaned clone\'s askEstimate and moveParts level are his owner\'s, as if he had moved there this season', nxt009)
test('NXT-010: after the winter window a purchase of a clone in his contract\'s last season is refused free-in-summer, while a renewal, a loan to the user or a season more opens', nxt010)
