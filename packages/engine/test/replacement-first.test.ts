// a club that would fall below its squad minimum buys a replacement first, then sells (rows in replacement-first-rows.ts).
import { test } from 'node:test'

import { mkt022, neg031, neg032 } from './replacement-first-rows.ts'

test('NEG-031: a purchase at the seller\'s minimum is agreed and waits; the seller opens its replacement; one replacement completes one sale; the window\'s end closes it no-replacement', neg031)
test('NEG-032: on a matchday the waiting deal pre-agrees once the seller has a replacement pending in; an AI bid for the user\'s clone waits for his own replacement', neg032)
test('MKT-022: an AI seller\'s replacement comes first: the cheapest fitting free agent in a window and on a matchday, rule D\'s purchase on a matchday with no free agent of the role, else the cheapest free agent', mkt022)
