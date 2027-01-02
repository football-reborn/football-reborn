// pre-contracts with another club's clone in his last season (WM-253). The rows live in pre-contract-rows.ts, shared with specs/adapters.
import { test } from 'node:test'

import { prc001, prc002, prc003, prc004, prc005, prc006, prc007, prc008, prc009, prc010, prc011, prc012, prc013, prc014, prc015, prc016, prc017, prc018, prc019, prc020, prc021, preContractWageNextSeason, renewalTalksStay } from './pre-contract-rows.ts'

test('PRC-001: the user\'s pre-contract agreed in the winter window is a pending transfer with no fee; the clone moves at the rollover', prc001)
test('PRC-002: his club renews him beside the talks and before he signs, a renewal first ends them; after he signs nothing moves him but the rollover', prc002)
test('PRC-003: the AI clubs make pre-contracts on the winter window\'s days and their matchday turns, at the first wage offer', prc003)
test('PRC-004: no pre-contract with an academy clone, a pending or talked-for clone, one not expiring, the user\'s own, or an ended pair', prc004)
test('PRC-005: outside the winter window and matchdays 20-38 nobody is approached', prc005)
test('PRC-006: the pre-contract and the move are in the news, the answers, the newspaper and the transfers view', prc006)
test('PRC-007: the clone scores a pre-contract with the time term; his reservation wage and the join chance follow', prc007)
test('PRC-008: the card, the talks mark, the squad and the negotiations views of a pre-contract', prc008)
test('PRC-009: the AI\'s pre-contracts replace a starter who leaves, plus one a season that strengthens, above every clone of his role', prc009)
test('PRC-010: several clubs hold pre-contract talks with one clone; he chooses the highest score and the others end chose-other', prc010)
test('PRC-011: three AI pre-contracts bar a fourth AI club and a second talk; the user is held back by no other club and not counted', prc011)
test('PRC-012: a pre-contract waits two days or one matchday, restarts after a walk-away, and answers at once on the deadline and last matchday', prc012)
test('PRC-013: a renewal ends every open pre-contract renewed; a pre-contract first ends the renewal and the other pre-contract', prc013)
test('PRC-014: the user\'s pre-contract waiting for his counter ends chose-other when an AI club wins him', prc014)
test('PRC-015: each pre-contract a club has signed beyond two takes 0.75 from the next clone\'s score', prc015)
test('PRC-016: another club\'s purchase talks leave an expiring clone open to the user\'s pre-contract; one waiting, or the user\'s own, bars it', prc016)
test('PRC-017: another club\'s pre-contract leaves an expiring clone open to the user\'s purchase and loan; one club holds one talk', prc017)
test('PRC-018: a pre-contract agreed first ends the open purchase and loan signed-elsewhere, leaving one pending transfer', prc018)
test('PRC-019: a purchase first ends the pre-contract chose-other with its item; a loan first ends it lent', prc019)
test('PRC-020: an ended pre-contract waits WM98.retryDays in a window, drops at the next matchday outside one, and the AI pick follows the same bar', prc020)
test('PRC-021: the card\'s preContractBlock names an agreed deal or the user\'s ended pre-contract, offers a loaned clone and is null otherwise', prc021)
// WM-253, WM-108, WM-111: unit tests of the AI's wage bill of a pre-contract
test('a signed pre-contract\'s wage is in the buyer\'s next-season bill only; a pending purchase\'s in both', preContractWageNextSeason)
test('a starter in open renewal talks stays for the AI\'s pre-contract pick, his ask in the next-season bill of its room', renewalTalksStay)
