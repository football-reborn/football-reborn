// A job offer on the Home (WM-134, WM-135): the offer's line names the club, its division, its budget and its squad's strength in
// stars (P7).
import assert from 'node:assert/strict'
import test from 'node:test'

import { offerFacts } from '../src/components/offer-text.ts'

const offer = { offerId: 6, clubId: 41, division: 3, budgetK: 12_000, squadStars: 3.5, bench: false }

test('an offer names its club\'s division, budget and squad stars', () => {
  assert.equal(offerFacts(offer), 'Liga Secunda Oceani · budget ₵12.0M · squad 3.5')
})

test('a Liga Prima club of another league and a budget under a million', () => {
  assert.equal(offerFacts({ ...offer, division: 4, budgetK: 850, squadStars: 4 }), 'Liga Prima Septentrionis · budget ₵850k · squad 4.0')
})
