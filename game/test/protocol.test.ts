// decodeRequest (runtime-design §11.4, DEC-13): one valid and several refused samples per message type, from samples.ts.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { MESSAGE_TYPES, decodeRequest, requestIdOf } from '../src/worker/decode.ts'
import { ALSO_VALID, BODY_CASES, VALID, sample, withCase, type Kind } from './samples.ts'

const KINDS: Kind[] = ['session', 'command', 'query']
const refusal = (raw: unknown) => {
  const r = decodeRequest(raw)
  return 'code' in r ? `${r.code}/${r.reason}` : 'accepted'
}

test('the samples hold one valid body for every message type the decoder takes, and no other', () => {
  for (const kind of KINDS) assert.deepEqual(Object.keys(VALID[kind]).sort(), [...MESSAGE_TYPES[kind]].sort(), kind)
  assert.deepEqual(Object.keys(BODY_CASES).filter((t) => !KINDS.some((k) => t in VALID[k])), [])
})

test('the valid sample of every message type, and the other valid forms, decode to themselves', () => {
  for (const kind of KINDS) for (const type of MESSAGE_TYPES[kind]) assert.deepEqual(decodeRequest(sample(kind, type)), sample(kind, type), `${kind} ${type}`)
  for (const [kind, type, assignment] of ALSO_VALID) {
    const m = withCase(sample(kind, type), assignment)
    assert.deepEqual(decodeRequest(m), m, `${type} ${assignment}`)
  }
  assert.deepEqual(decodeRequest({ v: 1, id: 3, kind: 'cancel' }), { v: 1, id: 3, kind: 'cancel' })
})

test('a v other than PROTOCOL_VERSION is refused protocol/version', () => {
  for (const c of ['v=0', 'v=2', 'v="1"', 'v=null', 'v=absent', 'v=1.5']) assert.equal(refusal(withCase(sample('query', 'career'), c)), 'protocol/version', c)
  assert.equal(refusal({ v: 2, id: 1, kind: 'cancel' }), 'protocol/version')
})

test('an unknown kind, an unknown type, or a type under another kind is refused protocol/unknown-type', () => {
  const m = sample('command', 'play-matchday')
  for (const c of ['kind="admin"', 'kind=absent', 'kind=7', 'body.type="delete-world"', 'body.type=absent', 'body.type=3', 'body.type="__proto__"', 'body.type="toString"', 'kind="query"', 'kind="session"']) {
    assert.equal(refusal(withCase(m, c)), 'protocol/unknown-type', c)
  }
  assert.equal(refusal(withCase(sample('query', 'career'), 'kind="command"')), 'protocol/unknown-type')
})

test('an id that is no safe positive integer is refused protocol/invalid-field', () => {
  for (const c of ['id=0', 'id=-1', 'id=1.5', 'id=NaN', 'id=Infinity', 'id=2^53', 'id="7"', 'id=null']) {
    assert.equal(refusal(withCase(sample('query', 'clubs'), c)), 'protocol/invalid-field', c)
    assert.equal(refusal(withCase({ v: 1, id: 4, kind: 'cancel' }, c)), 'protocol/invalid-field', `cancel ${c}`)
  }
})

test('a message that is not a plain object, an envelope with a missing or extra key, or a body that is not an object is refused protocol/shape', () => {
  for (const raw of [null, undefined, 7, 'career', [], [1], new Date(0), new Map()]) assert.equal(refusal(raw), 'protocol/shape', String(raw))
  for (const c of ['id=absent', 'body=absent', 'extra=1', 'body=[]', 'body="career"', 'body=null']) assert.equal(refusal(withCase(sample('query', 'career'), c)), 'protocol/shape', c)
  assert.equal(refusal({ v: 1, id: 3, kind: 'cancel', body: { type: 'cancel' } }), 'protocol/shape')
})

test('every message type refuses an extra key in its body protocol/shape', () => {
  for (const kind of KINDS) for (const type of MESSAGE_TYPES[kind]) assert.equal(refusal(withCase(sample(kind, type), 'body.__extra=1')), 'protocol/shape', `${kind} ${type}`)
})

test('every message type with fields refuses its listed cases', () => {
  for (const [type, cases] of Object.entries(BODY_CASES)) {
    const kind = KINDS.find((k) => type in VALID[k])!
    for (const c of cases) {
      const [assignment, reason] = typeof c === 'string' ? [c, c.endsWith('=absent') ? 'shape' : 'invalid-field'] : c
      assert.equal(refusal(withCase(sample(kind, type), `body.${assignment}`)), `protocol/${reason}`, `${type} ${assignment}`)
    }
  }
})

test('simulate-to carries the parts left to the manager as distinct known parts and talks as a boolean', () => {
  const body = { type: 'simulate-to', target: 'season-end', parts: ['lineup', 'captains', 'tactics'], talks: true }
  const raw = { v: 1, id: 9, kind: 'session', body }
  assert.deepEqual(decodeRequest(raw), raw)
  for (const parts of [['lineup', 'lineup'], ['lineup', 'bench'], ['lineup', 'lineup', 'captains'], 'lineup', null, [1]]) {
    const r = decodeRequest({ ...raw, body: { ...body, parts } })
    assert.ok('code' in r && r.code === 'protocol' && r.reason === 'invalid-field', JSON.stringify(parts))
  }
  for (const talks of ['true', 1, null, 0]) {
    const r = decodeRequest({ ...raw, body: { ...body, talks } })
    assert.ok('code' in r && r.code === 'protocol' && r.reason === 'invalid-field', String(talks))
  }
})

test('the decoded request is a new object: changing the message afterwards does not change it', () => {
  const m = sample('command', 'set-lineup') as unknown as { body: { lineup: { starters: number[] } } }
  const r = decodeRequest(m) as unknown as { body: { lineup: { starters: number[] } } }
  m.body.lineup.starters[0] = 99
  assert.equal(r.body.lineup.starters[0], 1)
})

test('requestIdOf answers a refused message with its own id when it is a safe positive integer, 0 otherwise', () => {
  assert.equal(requestIdOf({ v: 2, id: 41 }), 41)
  for (const raw of [null, { id: 0 }, { id: 1.5 }, { id: '3' }, []]) assert.equal(requestIdOf(raw), 0)
})
