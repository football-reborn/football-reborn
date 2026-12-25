// VIS-036, WM-113: the Home's answers to the user's own talks and the decision's Accept check, from answers-rows.ts.
import { test } from 'node:test'

import { acceptOnceCovered, vis036 } from './answers-rows.ts'

test('VIS-036: each answer to the user\'s own purchase or signing talks is printed on the page of its day, a counter waiting for him is not, a deal done is told once, and Accept is marked refused exactly when the command check refuses it', vis036)
test('a counter above the budget is marked insufficient-budget and refused; once the budget covers it the mark is gone and Accept is taken', acceptOnceCovered)
