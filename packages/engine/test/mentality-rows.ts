// MEN-002, MEN-003 (WM-300, WM-234): the sixth slider, mentality, in the engine's coach style, AI tactics, style term,
// commands, views and world codec.
import assert from 'node:assert/strict'

import {
  NEUTRAL_TACTICS, WM234, aiTactics, applyCommand, buildPackIndex, coachListView, coachStyle, createCareer, decodeWorld, runQuery, styleTerm, worldHash,
  type ClubId, type CoachListView, type LineupView, type ManagerCardView, type ManagerTerms, type RuntimePack, type Session, type Tactics,
} from '../src/index.ts'
import { codes, jsonOf } from './codec-rows.ts'
import { syntheticRuntimePack, testCoach, testUser } from './synthetic-pack.ts'

const NEUTRAL_STYLE = { tempo: 3, width: 3, pressing: 3, lineHeight: 3, passingStyle: 3, mentality: 3 }

/** MEN-002 (WM-57, WM-234, WM-300): coachStyle reads six levels and defaults the mentality of a five-level pack to 3; aiTactics
 * gives the manager's mentality; styleTerm counts only the five sliders; NEUTRAL_TACTICS holds mentality 3. */
export function men002(): void {
  const six = coachStyle({ style: [5, 1, 4, 2, 1, 5] })
  assert.deepEqual(six.style, { tempo: 5, width: 1, pressing: 4, lineHeight: 2, passingStyle: 1, mentality: 5 })
  const five = coachStyle({ style: [5, 1, 4, 2, 1] })
  assert.deepEqual(five.style, { tempo: 5, width: 1, pressing: 4, lineHeight: 2, passingStyle: 1, mentality: 3 })
  const none = coachStyle({})
  assert.equal(none.style, null)

  const fit0 = { tempo: 0, width: 0, pressing: 0, lineHeight: 0 }
  assert.deepEqual(aiTactics(fit0, six.style), { tempo: 5, width: 1, pressing: 4, lineHeight: 2, passingStyle: 1, mentality: 5 })
  assert.deepEqual(aiTactics(fit0, five.style), { tempo: 5, width: 1, pressing: 4, lineHeight: 2, passingStyle: 1, mentality: 3 })
  assert.deepEqual(aiTactics(fit0, null), NEUTRAL_STYLE)

  const manager: ManagerTerms = { formations: ['4-4-2'], develop: 0, motivate: 0, style: six.style }
  const atStyle = styleTerm(manager, six.style as Tactics)
  assert.equal(atStyle, WM234.style)
  assert.equal(styleTerm(manager, { ...(six.style as Tactics), mentality: 1 }), atStyle, 'the style term counts the five sliders of the style, not mentality')

  assert.equal((NEUTRAL_TACTICS as unknown as { mentality?: number }).mentality, 3)
}

/** MEN-003 (WM-300): each level is stored in the club's tactics and shown by the lineup view; manager cards and coach rows
 * carry six levels (the sixth 4, or 3 on each for a coach with none); the world round-trips; a missing mentality is shape and 0 range. */
export function men003(): void {
  const base = syntheticRuntimePack()
  const noStyleCoach = testCoach(buildPackIndex(base, 'synthetic'))
  const styleSix = [2, 4, 3, 3, 5, 4]
  const variant = {
    ...base,
    coaches: base.coaches.map((c) => {
      if (c.id !== noStyleCoach) return { ...c, style: styleSix }
      const { style: _style, ...rest } = c
      return rest
    }),
  } as unknown as RuntimePack
  const pack = buildPackIndex(variant, 'synthetic-men-003')
  const created = createCareer(pack, { seed: 'men-003', userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in created), 'createCareer refused the user club')
  const s = created as Session
  const draft = applyCommand(s, { type: 'auto-complete-draft' })
  assert.ok(draft.ok, 'auto-complete-draft accepted')
  const user = s.world.userClubId!

  for (const mentality of [1, 5] as const) {
    const tactics: Tactics = { tempo: 2, width: 4, pressing: 3, lineHeight: 3, passingStyle: 2, mentality }
    const r = applyCommand(s, { type: 'set-tactics', tactics })
    assert.ok(r.ok, `set-tactics mentality ${mentality} accepted`)
    assert.deepEqual(s.world.clubs[user].tactics, tactics, `club tactics hold mentality ${mentality}`)
    const view = runQuery(s, { type: 'lineup' }) as LineupView
    assert.equal(view.kind, 'lineup')
    assert.deepEqual(view.tactics, tactics, `lineup view tactics hold mentality ${mentality}`)
  }

  const withStyle = { tempo: 2, width: 4, pressing: 3, lineHeight: 3, passingStyle: 5, mentality: 4 }
  let cardsWith = 0, cardsWithout = 0
  for (const k of Object.keys(s.world.clubs).map(Number)) {
    const card = runQuery(s, { type: 'manager-card', clubId: k as ClubId }) as ManagerCardView
    assert.equal(card.kind, 'manager-card', `club ${k} has a manager card`)
    assert.ok(card.values, `club ${k} card has values`)
    const dnaId = k === user ? s.world.userManager!.dnaId : Object.values(s.world.coaches ?? {}).find((c) => c.clubId === k)!.dnaId
    const profile = pack.coachByPerson.get(dnaId)!
    assert.deepEqual(card.values.style, profile.style === undefined ? NEUTRAL_STYLE : withStyle, `club ${k} manager card style`)
    if (profile.style === undefined) cardsWithout++
    else cardsWith++
  }
  assert.ok(cardsWith > 0 && cardsWithout > 0, 'a manager card with a style and the coach with none')

  const list = coachListView(pack, 'men-003') as CoachListView
  assert.equal(list.kind, 'coach-list')
  assert.equal(list.coaches.length, pack.pack.coaches.length)
  let rowsWith = 0, rowsWithout = 0
  for (const row of list.coaches) {
    const coach = pack.pack.coaches.find((c) => c.id === row.coachId)!
    assert.deepEqual(row.legend.style, coach.style === undefined ? NEUTRAL_STYLE : withStyle, `coach row ${row.coachId} style`)
    if (coach.style === undefined) rowsWithout++
    else rowsWith++
  }
  assert.ok(rowsWith > 0 && rowsWithout > 0, 'a coach row with a style and the coach with none')

  const json = jsonOf(s.world)
  assert.deepEqual(codes(json), [], 'the world with mentality decodes')
  const decoded = decodeWorld(json)
  assert.ok('world' in decoded, 'the world decodes')
  assert.equal(worldHash(decoded.world), worldHash(s.world))
  assert.deepEqual(decoded.world.clubs[user].tactics, s.world.clubs[user].tactics, 'the world round-trips with the levels')
  assert.equal(decoded.world.clubs[user].tactics.mentality, 5)

  const noMentality = jsonOf(s.world)
  delete (noMentality.clubs[user].tactics as unknown as Record<string, unknown>).mentality
  assert.deepEqual(codes(noMentality), ['shape'], 'a missing mentality is shape')
  const zeroMentality = jsonOf(s.world)
  ;(zeroMentality.clubs[user].tactics as unknown as Record<string, unknown>).mentality = 0
  assert.deepEqual(codes(zeroMentality), ['range'], 'mentality 0 is range')
}
