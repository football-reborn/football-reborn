// WM-262, WM-264: the last texts of the cup day: the moment of a cup won dated by its final, the career saved on the cup day and
// its date, and the referee's card naming a cup match by its date.
import assert from 'node:assert/strict'
import test from 'node:test'

import { momentLine } from '../src/app/moments.ts'
import { saveMeta } from '../src/persistence/envelope.ts'
import type { Moment, RefereeMatchView } from '../src/worker/protocol.ts'
import { cupCareer, openOn } from './cup-day-host-rows.ts'

test('a cup won is dated by its final', () => {
  const cupWon = (date: number): Moment =>
    ({ kind: 'cup-won', season: 1, clubId: 1, division: 0, matchday: 30, date, cup: { kind: 'league', league: 0 } } as unknown as Moment)
  const lines: [number, string][] = [
    [33, 'Won in the final on Wednesday 27 April 7864'],
    [38, 'Won in the final on Wednesday 1 June 7864'],
    [39, 'Won in the final on Sunday 5 June 7864'],
  ]
  for (const [date, line] of lines) {
    const text = momentLine(cupWon(date))
    assert.equal(text, line, `date ${date}`)
    assert.equal(/matchday/i.test(text), false, `date ${date}: ${text}`)
  }
  const title = { kind: 'title', season: 1, clubId: 1, division: 0, matchday: 30, date: null, cup: null } as unknown as Moment
  assert.equal(momentLine(title), 'Decided on matchday 30')
})

test('a career saved on the cup day keeps its date', async () => {
  const { md, day } = await cupCareer()
  const h = await openOn(day)
  const s = h.host.session()!
  const phase = s.world.phase
  assert.ok(phase.kind === 'cup-day', 'the career stands on its cup day')
  const meta = saveMeta(s, new Date(Date.UTC(2026, 11, 17)).toISOString())
  assert.equal(meta.phase, 'cup-day')
  assert.equal(meta.matchday, md)
  assert.equal(meta.day, phase.date)
})

test('a referee\'s cup match is named by its date', async () => {
  const file: string = '../src/app/referee.ts'
  const { refereeMatchWhen } = await import(file) as {
    refereeMatchWhen: (m: RefereeMatchView, season: number, competition: string) => string
  }
  const match = (competition: number, day: number | null, matchday: number | null): RefereeMatchView => ({
    competition, day, matchday, homeId: 1, awayId: 2, homeGoals: 1, awayGoals: 0, yellow: 0, red: 0, penalties: 0,
  })
  assert.equal(refereeMatchWhen(match(14, 3, null), 1, ''), 'Friendly, day 3')
  assert.equal(refereeMatchWhen(match(0, null, 12), 1, 'Liga Prima Maris Nostri'), 'Matchday 12')
  assert.equal(refereeMatchWhen(match(8, null, 6), 1, 'Calix Maris Nostri'), 'Calix Maris Nostri, Wednesday 7 October 7863')
  assert.equal(refereeMatchWhen(match(12, null, 39), 1, 'Calix Victorum'), 'Calix Victorum, Sunday 5 June 7864')
})
