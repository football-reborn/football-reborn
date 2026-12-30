// whether the user can make an offer for a clone that is not his, and the reason in one line when he cannot (app/offer.ts): WM-99's
// order among the reasons the card and the search know, the deadline day open as any window day, the window named next as the
// engine names it (WM-91), and the protocol's constants equal to the engine's. WM-245: on a matchday an offer for a clone at a club
// is open; WM-92, WM-99: so is a free agent's signing, which joins the next window. WM-92: the user holds 6 open negotiations, AI
// clubs 3.
import assert from 'node:assert/strict'
import test from 'node:test'

import { WM39, WM91, WM92 } from '@football-reborn/engine'

import { answerMoment, buyerTalks, loanRefusalText, nextWindow, offerBlock, offerBlockText, offerTabs, overBudget, renewalBlockText } from '../src/app/offer.ts'
import { en } from '../src/i18n/en.ts'
import { formatDate, summerDayDate, t, winterDayDate } from '../src/i18n/t.ts'
import { ELIGIBLE_AGE, OPEN_NEGOTIATIONS_MAX, WINDOW_DAYS, WINTER_AFTER_MATCHDAY, type NegotiationView, type PhaseView } from '../src/worker/protocol.ts'

const summer = (day: number): PhaseView => ({ name: 'summer-window', day, matchday: null })
const matchday = (next: number): PhaseView => ({ name: 'matchday', day: null, matchday: next })
const base = { user: 4, phase: summer(4), academy: false, talks: false, open: 0 }

test('the protocol\'s window days, winter matchday and open negotiations equal WM-91\'s and WM-92\'s', () => {
  assert.deepEqual(WINDOW_DAYS, { summer: WM91.summer, winter: WM91.winter })
  assert.equal(WINTER_AFTER_MATCHDAY, WM91.winterAfterMatchday)
  assert.equal(OPEN_NEGOTIATIONS_MAX, WM92.maxOpenUser)
  assert.equal(OPEN_NEGOTIATIONS_MAX, 12)
  assert.equal(ELIGIBLE_AGE, WM39.eligibleAge)   // another club's clone may be asked on loan from it
})

test('an offer is open on any window day, the deadline day included', () => {
  for (const day of [1, 4, WINDOW_DAYS.summer]) assert.equal(offerBlock({ ...base, phase: summer(day) }), null, `summer day ${day}`)
  assert.equal(offerBlock({ ...base, phase: { name: 'winter-window', day: WINDOW_DAYS.winter, matchday: null } }), null)
})

test('the reasons come in WM-99\'s order: no club, no window, an academy clone, the most open negotiations', () => {
  assert.equal(offerBlock({ ...base, user: null, phase: matchday(3), academy: true, open: 12 }), 'no-club')
  assert.equal(offerBlock({ ...base, phase: { name: 'draft', day: null, matchday: null }, academy: true, open: 12 }), 'window-closed')
  assert.equal(offerBlock({ ...base, phase: { name: 'draft', day: null, matchday: null } }), 'window-closed')
  assert.equal(offerBlock({ ...base, academy: true, open: 12 }), 'academy')
  assert.equal(offerBlock({ ...base, open: 12 }), 'negotiation-limit')
  assert.equal(offerBlock({ ...base, open: 11 }), null)
  assert.equal(offerBlock({ ...base, open: 3 }), null)
  // talks already open on this clone go on at the limit
  assert.equal(offerBlock({ ...base, talks: true, open: 12 }), null)
})

test('on a matchday a clone at a club and a free agent take an offer; outside the season\'s matchdays neither does', () => {
  for (const next of [1, WINTER_AFTER_MATCHDAY, WINTER_AFTER_MATCHDAY + 1, 38]) {
    assert.equal(offerBlock({ ...base, phase: matchday(next) }), null, `matchday ${next}`)
    assert.equal(offerBlock({ ...base, phase: matchday(next) }), null, `free agent, matchday ${next}`)
  }
  assert.equal(offerBlock({ ...base, phase: matchday(3), academy: true }), 'academy')
  assert.equal(offerBlock({ ...base, phase: matchday(3), open: 12 }), 'negotiation-limit')
  for (const name of ['draft', 'summary', 'youth-draft'] as const) {
    assert.equal(offerBlock({ ...base, phase: { name, day: null, matchday: null } }), 'window-closed', name)
    assert.equal(offerBlock({ ...base, phase: { name, day: null, matchday: null } }), 'window-closed', `free agent, ${name}`)
  }
})

test('the user\'s open talks as buyer count purchases and free agents, not renewals, sales or ended talks', () => {
  const n = (negotiationId: number, cloneId: number, extra: Partial<NegotiationView>) => ({ negotiationId, cloneId, kind: 'purchase', side: 'buyer', status: 'open', ...extra }) as NegotiationView
  const mine = buyerTalks([
    n(1, 10, {}), n(2, 11, { kind: 'free-agent' }), n(3, 12, { kind: 'renewal' }), n(4, 13, { side: 'seller' }), n(5, 14, { status: 'closed' }),
  ])
  assert.deepEqual([...mine.keys()], [10, 11])
  assert.equal(mine.get(11)?.negotiationId, 2)
  assert.equal(buyerTalks(null).size, 0)
})

test('outside the windows the next one is the engine\'s: summer of the season from the draft, winter up to matchday 19, else next season\'s summer', () => {
  assert.deepEqual(nextWindow({ name: 'draft', day: null, matchday: null }, 1), { window: 'summer', season: 1 })
  assert.deepEqual(nextWindow(matchday(1), 1), { window: 'winter', season: 1 })
  assert.deepEqual(nextWindow(matchday(WINTER_AFTER_MATCHDAY), 1), { window: 'winter', season: 1 })
  assert.deepEqual(nextWindow(matchday(WINTER_AFTER_MATCHDAY + 1), 1), { window: 'summer', season: 2 })
  assert.deepEqual(nextWindow({ name: 'summary', day: null, matchday: null }, 1), { window: 'summer', season: 2 })
})

test('each reason reads as one plain sentence, naming the next window outside them', () => {
  assert.equal(offerBlockText('window-closed', matchday(1), 1), 'Offers open in the winter window, after matchday 19.')
  assert.equal(offerBlockText('window-closed', matchday(25), 1), 'Offers open in the summer window of season 2.')
  assert.equal(offerBlockText('academy', summer(4), 1), 'Academy players cannot be bought.')
  assert.equal(offerBlockText('negotiation-limit', summer(4), 1), 'You have 12 open negotiations; end one to make another offer.')
  assert.equal(offerBlockText('no-club', summer(4), 1), 'You have no club, so you cannot make offers.')
})

test('a loan refusal names the next window\'s first day or its own copy, and an unknown code the general one', () => {
  assert.equal(loanRefusalText('window-closed', matchday(3), 1),
    `Loans are agreed in the transfer windows: the next opens on ${formatDate(winterDayDate(1, 1))}, the winter window after matchday 19.`)
  assert.equal(loanRefusalText('lent-this-season', summer(4), 1), 'He has already been on loan this season.')
  assert.equal(loanRefusalText('no-such-refusal', summer(4), 1), 'That clone cannot be loaned.')
})

test('the Offer sheet shows Buy now, Free in summer and Loan for a pre-contract in a window, Free in summer alone on a matchday or cup day, and Transfer and Loan without one', () => {
  assert.deepEqual(offerTabs({ preContract: false, phase: summer(4) }), ['transfer', 'loan'])
  assert.deepEqual(offerTabs({ preContract: false, phase: matchday(20) }), ['transfer', 'loan'])
  assert.deepEqual(offerTabs({ preContract: true, phase: summer(4) }), ['transfer', 'free', 'loan'])
  assert.deepEqual(offerTabs({ preContract: true, phase: { name: 'winter-window', day: 1, matchday: null } }), ['transfer', 'free', 'loan'])
  assert.deepEqual(offerTabs({ preContract: true, phase: matchday(20) }), ['free'])
  assert.deepEqual(offerTabs({ preContract: true, phase: { name: 'cup-day', day: null, matchday: 24 } }), ['free'])
})

// WM-99, WM-245: the fee against the budget less the committed fees, as the engine's completion check holds it
test('a purchase fee is over the budget by the amount above the budget less the committed fees, and within it at that amount', () => {
  assert.equal(overBudget(16_000, 21_000), 5000)
  assert.equal(overBudget(16_000, 16_000), null)
  assert.equal(overBudget(16_000, 15_990), null)
  assert.equal(overBudget(16_000 - 4000, 13_000), 1000)
  assert.equal(overBudget(-500, 0), 500)
})

test('the rejection\'s copy names the limit from the protocol, not a literal', () => {
  assert.equal(en['rejection.negotiation-limit'], 'You already have {max} open negotiations; end one first.')
  assert.equal(t('rejection.negotiation-limit', { max: OPEN_NEGOTIATIONS_MAX }), 'You already have 12 open negotiations; end one first.')
})

test('a cup day offers as its league matchday does, for a club clone and a free agent, and names the same next window', () => {
  const cupDay = (matchday: number): PhaseView => ({ name: 'cup-day', day: null, matchday })
  for (const n of [1, WINTER_AFTER_MATCHDAY, WINTER_AFTER_MATCHDAY + 1, 38]) {
    assert.equal(offerBlock({ ...base, phase: cupDay(n) }), null, `cup day ${n}`)
    assert.equal(offerBlock({ ...base, phase: cupDay(n) }), null, `free agent, cup day ${n}`)
  }
  for (const n of [3, 17]) assert.deepEqual(nextWindow(cupDay(n), 1), { window: 'winter', season: 1 })
  for (const n of [24, 38]) assert.deepEqual(nextWindow(cupDay(n), 1), { window: 'summer', season: 2 })
})

test('WM-91, WM-99: the other side answers at once on the deadline day, with the match on a matchday or cup day, else on the next window day', () => {
  assert.equal(answerMoment(summer(4)), 'next-day')
  assert.equal(answerMoment(summer(WINDOW_DAYS.summer)), 'now')
  assert.equal(answerMoment({ name: 'winter-window', day: WINDOW_DAYS.winter, matchday: null }), 'now')
  assert.equal(answerMoment(matchday(3)), 'matchday')
  assert.equal(answerMoment({ name: 'cup-day', day: null, matchday: 3 }), 'cup-day')
})

test('a failed renewal names its reason, when it opens again and whether he leaves for nothing', () => {
  assert.equal(renewalBlockText({ reason: 'terms', opens: { kind: 'day', day: 5 }, leaves: true }, summer(2), 1),
    `${t('card.renewal-block.terms')} ${t('card.renewal-opens.day', { date: formatDate(summerDayDate(1, 5)) })} ${t('card.renewal-leaves')}`)
  assert.equal(renewalBlockText({ reason: 'place', opens: { kind: 'after-window' }, leaves: true }, summer(2), 1),
    `${t('card.renewal-block.place')} ${t('card.renewal-opens.after-window')} ${t('card.renewal-leaves')}`)
  assert.equal(renewalBlockText({ reason: 'walked-away', opens: { kind: 'matchday' }, leaves: false }, matchday(5), 1),
    `${t('card.renewal-block.walked-away')} ${t('card.renewal-opens.matchday')}`)
  assert.equal(renewalBlockText({ reason: 'terms', opens: { kind: 'day', day: 2 }, leaves: false }, { name: 'winter-window', day: 1, matchday: null }, 3),
    `${t('card.renewal-block.terms')} ${t('card.renewal-opens.day', { date: formatDate(winterDayDate(3, 2)) })}`)
})
