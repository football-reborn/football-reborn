// the ended talks the Home panel and Market › Negotiations › Ended read (stores/ended-talks.ts) and the refusal reason both give
// (app/talk-lines.ts).
import assert from 'node:assert/strict'
import test from 'node:test'

import { refusalWhy } from '../src/app/talk-lines.ts'
import { en } from '../src/i18n/en.ts'
import {
  ENDED_TALKS_MAX, addEndedTalks, endedTalksKey, readEndedTalks, removeEndedTalks, useEndedTalks, writeEndedTalks,
  type EndedTalk,
} from '../src/stores/ended-talks.ts'
import type { CloneNameView, EventView, NegotiationView } from '../src/worker/protocol.ts'

const BUYER = 7, SELLER = 4
const NAME: CloneNameView = { firstName: 'Lorin', dnaCode: 'VAX', generation: 1, dnaName: null, dnaPrimeYear: null }
const SELLER_NAME = 'Aurum Vetus'
const BUYER_NAME = 'Serdica Venerabilis'
const clubName = (id: number | null) => (id === BUYER ? BUYER_NAME : id === SELLER ? SELLER_NAME : '')

const fill = (text: string, params: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k]))

function talk(over: Partial<NegotiationView> = {}): NegotiationView {
  return {
    negotiationId: 1, kind: 'purchase', cloneId: 11, name: NAME, buyerId: BUYER, sellerId: SELLER, side: 'buyer', stage: 'fee', turn: 'buyer',
    status: 'closed', end: 'refused', refusal: null, openedDay: 3, fee: null, terms: null, facts: null, otherBids: 0,
    deadlineAnswersLeft: null, otherAgreed: false, talking: 0, joins: null, nextSeason: false, loaned: false, lentTo: null, waits: null, ...over,
  }
}

const update = (n: NegotiationView | null, status: Extract<EventView, { type: 'negotiation-updated' }>['status'] = 'closed'): EventView =>
  ({ type: 'negotiation-updated', negotiationId: n?.negotiationId ?? 1, status, reveal: 0, talk: n })

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  }
}

test('ended talks are added newest first, deduped by season, opened day, negotiation and clone, and capped at 100', () => {
  const first = talk({ negotiationId: 1, cloneId: 11 })
  const second = talk({ negotiationId: 2, cloneId: 12 })
  const got = addEndedTalks([], [update(first), update(second)], 1)
  assert.deepEqual(got.map((x) => x.talk.negotiationId), [2, 1])
  assert.deepEqual(got.map((x) => x.season), [1, 1])
  // a replay of the same events adds nothing
  assert.equal(addEndedTalks(got, [update(first), update(second)], 1), got)
  // a duplicate within one list is added once
  assert.deepEqual(addEndedTalks([], [update(first), update(first)], 1).map((x) => x.talk.negotiationId), [1])
  // the same talk in another season is another ended talk
  assert.deepEqual(addEndedTalks(got, [update(first)], 2).map((x) => x.season), [2, 1, 1])
  // at most 100 kept, newest first
  const many = Array.from({ length: ENDED_TALKS_MAX + 5 }, (_, i) => talk({ negotiationId: i + 1, cloneId: i + 1 }))
  const kept = addEndedTalks([], many.map((n) => update(n)), 1)
  assert.equal(kept.length, ENDED_TALKS_MAX)
  assert.equal(kept[0]!.talk.negotiationId, ENDED_TALKS_MAX + 5)
})

test('walked-away ends, completions, sales, other updates and a talk with no end are left out', () => {
  const events: EventView[] = [
    update(talk({ negotiationId: 1, end: 'walked-away' })),
    update(talk({ negotiationId: 2, end: null })),
    update(talk({ negotiationId: 3, status: 'completed', end: null }), 'completed'),
    update(talk({ negotiationId: 4, side: 'seller', end: 'rejected' })),
    update(talk({ negotiationId: 5, end: 'rejected' }), 'completed'),
    update(null),
    { type: 'moment', moment: { kind: 'title', key: 'x' } } as unknown as EventView,
  ]
  assert.deepEqual(addEndedTalks([], events, 1), [])
})

test('a career\'s ended talks round-trip through a fake storage under fr-ended-talks:<careerId>, and removal drops them', () => {
  const storage = memoryStorage()
  const list: EndedTalk[] = [{ season: 1, talk: talk() }]
  writeEndedTalks(storage, 'career-7', list)
  assert.ok(storage.data.has(endedTalksKey('career-7')))
  assert.equal(endedTalksKey('career-7'), 'fr-ended-talks:career-7')
  assert.deepEqual(readEndedTalks(storage, 'career-7'), list)
  removeEndedTalks(storage, 'career-7')
  assert.deepEqual(readEndedTalks(storage, 'career-7'), [])
  assert.deepEqual(readEndedTalks(undefined, 'career-7'), [])
})

test('a malformed kept value reads as empty', () => {
  const bad = ['not json', 'null', '{}', '[1]', '[{"season":1,"talk":null}]', '[{"season":1,"talk":{"cloneId":"x"}}]', '[{"talk":{"cloneId":1}}]']
  for (const value of bad) {
    const storage = memoryStorage({ [endedTalksKey('c')]: value })
    assert.deepEqual(readEndedTalks(storage, 'c'), [], value)
  }
  const good = memoryStorage({ [endedTalksKey('c')]: JSON.stringify([{ season: 1, talk: { cloneId: 4 } }]) })
  assert.equal(readEndedTalks(good, 'c').length, 1)
})

test('a storage that refuses reads as empty, writes nothing and removes nothing without throwing', () => {
  const throwing = {
    getItem: () => { throw new Error('SecurityError') },
    setItem: () => { throw new Error('QuotaExceededError') },
    removeItem: () => { throw new Error('SecurityError') },
  }
  assert.deepEqual(readEndedTalks(throwing, 'c'), [])
  assert.doesNotThrow(() => writeEndedTalks(throwing, 'c', [{ season: 1, talk: talk() }]))
  assert.doesNotThrow(() => removeEndedTalks(throwing, 'c'))
})

test('the store plays events into memory, opens a career\'s kept list and close empties it and removes its key', () => {
  const storage = memoryStorage()
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true })
  try {
    useEndedTalks.setState({ careerId: null, talks: [] })
    useEndedTalks.getState().open('career-9')
    assert.deepEqual(useEndedTalks.getState().talks, [])
    useEndedTalks.getState().play([update(talk({ negotiationId: 1 })), update(talk({ negotiationId: 2 }))], 1)
    assert.deepEqual(useEndedTalks.getState().talks.map((x) => x.talk.negotiationId), [2, 1])
    assert.ok(storage.data.has(endedTalksKey('career-9')))
    // a reload reads the same list back
    useEndedTalks.setState({ careerId: null, talks: [] })
    useEndedTalks.getState().open('career-9')
    assert.deepEqual(useEndedTalks.getState().talks.map((x) => x.talk.negotiationId), [2, 1])
    useEndedTalks.getState().close()
    assert.deepEqual(useEndedTalks.getState().talks, [])
    assert.equal(storage.data.has(endedTalksKey('career-9')), false)
    // a null careerId is memory only
    useEndedTalks.getState().open(null)
    useEndedTalks.getState().play([update(talk({ negotiationId: 3 }))], 1)
    assert.equal(useEndedTalks.getState().talks.length, 1)
  } finally {
    if (had) Object.defineProperty(globalThis, 'localStorage', had)
    else Reflect.deleteProperty(globalThis, 'localStorage')
    useEndedTalks.setState({ careerId: null, talks: [] })
  }
})

test('refusalWhy names the clone\'s reason for a buyer, a loan and a sale, and nothing without a reason', () => {
  for (const refusal of ['place', 'level', 'wage', 'stay'] as const) {
    const reason = en[`news.answer.refused.${refusal}`]
    assert.equal(refusalWhy(talk({ end: 'refused', refusal }), clubName),
      fill(en['negotiations.end.refused-why'], { reason }))
    assert.equal(refusalWhy(talk({ kind: 'loan', end: 'refused', refusal }), clubName),
      fill(en['negotiations.end.loan-refused-why'], { reason }))
    const saleReason = en[`news.fell-through.refused.${refusal}`]
    assert.equal(refusalWhy(talk({ side: 'seller', end: 'refused', refusal }), clubName),
      fill(en['negotiations.end-sale.refused-why'], { club: BUYER_NAME, reason: saleReason }))
  }
  assert.equal(refusalWhy(talk({ end: 'refused', refusal: null }), clubName), null)
  assert.equal(refusalWhy(talk({ end: 'rejected', refusal: 'level' }), clubName), null)
  // a renewal refused for his place says he plays too little; every other renewal refusal keeps the buyer's wording
  assert.equal(refusalWhy(talk({ kind: 'renewal', end: 'refused', refusal: 'place' }), clubName), en['negotiations.end.renewal-refused-place'])
  for (const refusal of ['level', 'wage', 'stay'] as const) {
    const reason = en[`news.answer.refused.${refusal}`]
    assert.equal(refusalWhy(talk({ kind: 'renewal', end: 'refused', refusal }), clubName), fill(en['negotiations.end.refused-why'], { reason }))
  }
})
