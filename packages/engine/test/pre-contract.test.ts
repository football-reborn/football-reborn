// pre-contracts with another club's clone in his last season (WM-253). The rows live in pre-contract-rows.ts, shared with specs/adapters.
import { test } from 'node:test'

import { prc001, prc002, prc003, prc004, prc005, prc006, prc007, prc008, prc009, preContractWageNextSeason, renewalTalksStay } from './pre-contract-rows.ts'

test('PRC-001: the user\'s pre-contract agreed in the winter window is a pending transfer with no fee; the clone moves at the rollover', prc001)
test('PRC-002: his club renews him beside the talks and before he signs, a renewal first ends them; after he signs nothing moves him but the rollover', prc002)
test('PRC-003: the AI clubs make pre-contracts on the winter window\'s days and their matchday turns, at the first wage offer', prc003)
test('PRC-004: no pre-contract with an academy clone, a pending or talked-for clone, one not expiring, the user\'s own, or an ended pair', prc004)
test('PRC-005: outside the winter window and matchdays 20-38 nobody is approached', prc005)
test('PRC-006: the pre-contract and the move are in the news, the answers, the newspaper and the transfers view', prc006)
test('PRC-007: the clone scores a pre-contract with the time term; his reservation wage and the join chance follow', prc007)
test('PRC-008: the card, the talks mark, the squad and the negotiations views of a pre-contract', prc008)
test('PRC-009: the AI\'s pre-contracts replace a starter who leaves, plus one a season that strengthens, above every clone of his role', prc009)
// WM-253, WM-108, WM-111: unit tests of the AI's wage bill of a pre-contract
test('a signed pre-contract\'s wage is in the buyer\'s next-season bill only; a pending purchase\'s in both', preContractWageNextSeason)
test('a starter in open renewal talks stays for the AI\'s pre-contract pick, his ask in the next-season bill of its room', renewalTalksStay)
