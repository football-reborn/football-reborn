// WM-311: purchases over the budget wait for the money and the user chooses what completes, what waits and what is cancelled.
import { test } from 'node:test'

import { money001, money002, money003, money004, money005, money006, money007, money008, money009, money010, money011 } from './purchase-wait-rows.ts'

test('MONEY-001: two purchases over the budget together ask, buy nothing and raise one purchases-over-budget decision', money001)
test('MONEY-002: settle-purchases buys one and cancels the other; bad ids and an over-budget sum are refused', money002)
test('MONEY-003: asking the seller to wait holds the deal, which completes by itself as the budget grows', money003)
test('MONEY-004: a no to the seller ends the purchase insufficient-budget', money004)
test('MONEY-005: the wait chance is higher when listed, lower with a rival and with more days left', money005)
test('MONEY-006: the window end and the last matchday close a money wait insufficient-budget', money006)
test('MONEY-007: accept with wait asks the seller in the fee stage and the terms stage', money007)
test('MONEY-008: within the budget nothing changes', money008)
test('MONEY-009: an AI buyer asks the user as seller, who answers yes or no', money009)
test('MONEY-010: under the autopilot the decisions do not hold and the step settles them; the harness stays as today', money010)
test('MONEY-011: a world with money waits and held fields validates and round-trips', money011)
