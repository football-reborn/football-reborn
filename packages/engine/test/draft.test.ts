import assert from 'node:assert/strict'
import { test } from 'node:test'

import { buildDerived, buildPackIndex, chooseDraftPick, draftOnClock, draftStep, runDraft, seedWorld, startDraft, type CloneId } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')

test('draftStep refuses a pick outside the options of the club on the clock', () => {
  const w = seedWorld(pack, { seed: 'd', userClubId: pack.league.clubIds[0] })
  const s = startDraft(w)
  const { options } = draftOnClock(w, s)!
  const outside = Object.values(w.clones).find((c) => !options.includes(c.id))!.id
  const before = Object.values(w.clones).filter((c) => c.clubId !== null).length
  assert.throws(() => draftStep(w, s, () => outside), /not an option/)
  assert.equal(Object.values(w.clones).filter((c) => c.clubId !== null).length, before)
})

test('a clone picked in the draft holds no shirt number until the draft is over', () => {
  const w = seedWorld(pack, { seed: 'd-shirt', userClubId: pack.league.clubIds[0] })
  const s = startDraft(w)
  const { options } = draftOnClock(w, s)!
  draftStep(w, s, () => options[0])
  assert.notEqual(w.clones[options[0]].clubId, null)
  assert.equal(w.clones[options[0]].shirt, null)
})

test('a finished draft has nobody on the clock and stays finished', () => {
  const w = seedWorld(pack, { seed: 'd', userClubId: pack.league.clubIds[0] })
  const d = buildDerived(w)
  const ai = (club: number, options: CloneId[]) => chooseDraftPick(w, d, club as never, options)
  const done = runDraft(w, startDraft(w), ai)
  assert.equal(done.done, true)
  assert.equal(draftOnClock(w, done), null)
  assert.deepEqual(draftStep(w, done, ai), done)
  assert.equal(Object.values(w.clones).filter((c) => c.clubId !== null).length, 500)
})

test('the draft keeps each round\'s picks in pick order, and a finished draft keeps them all', () => {
  const w = seedWorld(pack, { seed: 'd-picks', userClubId: pack.league.clubIds[0] })
  const d = buildDerived(w)
  const taken: CloneId[][] = []
  const ai = (club: number, options: CloneId[]) => chooseDraftPick(w, d, club as never, options)
  let s = startDraft(w)
  assert.equal(s.picks, undefined)
  while (!s.done) {
    const round = s.cursor.round
    s = draftStep(w, s, (club, options) => { const id = ai(club, options); (taken[round] ??= []).push(id); return id })
    if (!s.done) assert.deepEqual(s.picks![s.cursor.round] ?? [], taken[s.cursor.round] ?? [])
  }
  assert.deepEqual(s.picks, s.order.map((_, k) => taken[k] ?? []))
  for (const [k, ids] of s.picks!.entries()) ids.forEach((id, turn) => assert.equal(w.clones[id].clubId, s.order[k][turn]))
})
