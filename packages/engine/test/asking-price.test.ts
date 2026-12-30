// the asking price on a listed clone, an AI club's own listed clone's falling price, the bargain chance and the bargain bid.
// The rows live in asking-price-rows.ts, shared with specs/adapters/asking-price.ts.
import { test } from 'node:test'

import { mkt050, mkt051, mkt052, mkt053, mkt054, mkt055, mkt056, mkt057, mkt058, mkt059, mkt060, mkt061, mkt062, mkt063, mkt064, mkt065, mkt066, mkt080 } from './asking-price-rows.ts'

test('MKT-050: set-listed takes, keeps, defaults and refuses an asking price', mkt050)
test('MKT-051: a move or an unlisting clears the asking price and unsold windows', mkt051)
test('MKT-052: leaving each deadline day counts unsold windows for the listed clones', mkt052)
test('MKT-053: askingCut adds its three conditions and askingBase falls with the unsold windows', mkt053)
test('MKT-054: buyers read a user asking price at it and an AI listed clone falls with its unsold windows', mkt054)
test('MKT-055: askingBidFactor falls with the unsold windows and every first fee offer is below the asking price', mkt055)
test('MKT-056: bargainChance is a smooth curve in the price ratio and the unsold windows', mkt056)
test('MKT-057: AI clubs try the day\'s bargains and skip an open bid, no wage room or their own clone', mkt057)
test('MKT-058: dayBargains lists priced club clones by price ratio and makes a low price a bargain', mkt058)
test('MKT-059: a bargain bid stays open after a signing and is withdrawn once its fee is not covered', mkt059)
test('MKT-060: clone rows and cards read the asking price', mkt060)
test('MKT-061: an AI club\'s asking price is never cut below WM310.floor × his value', mkt061)
test('MKT-062: a first bid for a clone priced at WM-99\'s fee minimum opens at it', mkt062)
test('MKT-063: a listed clone\'s seller counters at most A and agrees an offer at A', mkt063)
test('MKT-064: another club\'s agreed fee above A still draws a counter above it, and an unlisted clone is unchanged', mkt064)
test('MKT-065: an AI listed clone\'s price is its estimate raised by the window\'s margin', mkt065)
test('MKT-066: a waiting counter above the new price comes down to it, unless another club agreed more', mkt066)
test('MKT-080: a listed clone\'s seller reads an offer against the held share of A and counters at most A', mkt080)
