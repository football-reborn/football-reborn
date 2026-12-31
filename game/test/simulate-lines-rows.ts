// UI-2965: the line under each Simulate to choice says what it plays and where it stops, by phase. A table of exact texts for
// simulateLine across the phases, with and without a club, and a matchday target; and the choices each phase offers.
import assert from 'node:assert/strict'

import { simulateChoices, simulateLine } from '../src/components/simulate-lines.ts'
import type { PhaseView, SimulateTarget } from '../src/worker/protocol.ts'

const P = (name: PhaseView['name'], day: number | null = null, matchday: number | null = null): PhaseView => ({ name, day, matchday })

const DECIDE = ', or sooner when a decision waits.'
const YOUTH = 'Stops at once while the youth draft is on; Continue moves it on.'

const TARGETS: SimulateTarget[] = ['next-window', 'window-end', 'season-end', 'next-decision', { matchday: 25 }]

/** UI-2965: simulateLine's exact text for each target and phase, and its shape. */
export function ui2965(): void {
  const texts: string[] = []
  const check = (target: SimulateTarget, phase: PhaseView, expected: string | null, name: string, club = true): void => {
    assert.equal(simulateLine(target, phase, club), expected, name)
    if (expected !== null) texts.push(expected)
  }

  const summerDay1 = P('summer-window', 1)
  check('window-end', summerDay1, 'Plays the window’s 21 days left; stops before matchday 1' + DECIDE, 'summer day 1, window-end')
  check('next-decision', summerDay1, null, 'summer day 1, next-decision')
  check('season-end', summerDay1, 'Plays the window’s 21 days left, 38 matchdays and the winter window; stops at the season review' + DECIDE, 'summer day 1, season-end')
  check('next-window', summerDay1, null, 'summer day 1, next-window')

  const summerDay21 = P('summer-window', 21)
  check('window-end', summerDay21, 'Plays the window’s last day; stops before matchday 1' + DECIDE, 'summer day 21, window-end')
  check('season-end', summerDay21, 'Plays the window’s last day, 38 matchdays and the winter window; stops at the season review' + DECIDE, 'summer day 21, season-end')

  const matchday1 = P('matchday', null, 1)
  check('next-window', matchday1, 'Plays 19 matchdays; stops on the winter window’s first day' + DECIDE, 'matchday 1, next-window')
  check('season-end', matchday1, 'Plays 38 matchdays and the winter window; stops at the season review' + DECIDE, 'matchday 1, season-end')
  check('window-end', matchday1, null, 'matchday 1, window-end')

  const matchday2 = P('matchday', null, 2)
  check('season-end', matchday2, 'Plays 37 matchdays and the winter window; stops at the season review' + DECIDE, 'matchday 2, season-end')

  const matchday19 = P('matchday', null, 19)
  check('next-window', matchday19, 'Plays matchday 19; stops on the winter window’s first day' + DECIDE, 'matchday 19, next-window')
  check('season-end', matchday19, 'Plays 20 matchdays and the winter window; stops at the season review' + DECIDE, 'matchday 19, season-end')

  const matchday20 = P('matchday', null, 20)
  check('season-end', matchday20, 'Plays 19 matchdays; stops at the season review' + DECIDE, 'matchday 20, season-end')

  const matchday38 = P('matchday', null, 38)
  check('season-end', matchday38, 'Plays matchday 38; stops at the season review' + DECIDE, 'matchday 38, season-end')

  const cupDay17 = P('cup-day', null, 17)
  check('next-window', cupDay17, 'Plays the day’s cup matches and 2 matchdays; stops on the winter window’s first day' + DECIDE, 'cup day after 17, next-window')
  check('season-end', cupDay17, 'Plays the day’s cup matches, 21 matchdays and the winter window; stops at the season review' + DECIDE, 'cup day after 17, season-end')

  const cupDay38 = P('cup-day', null, 38)
  check('season-end', cupDay38, 'Plays the day’s cup matches; stops at the season review' + DECIDE, 'cup day after 38, season-end')

  const winterDay1 = P('winter-window', 1)
  check('window-end', winterDay1, 'Plays the window’s 10 days left; stops before matchday 20' + DECIDE, 'winter day 1, window-end')
  check('season-end', winterDay1, 'Plays the window’s 10 days left and 19 matchdays; stops at the season review' + DECIDE, 'winter day 1, season-end')

  const winterDay10 = P('winter-window', 10)
  check('window-end', winterDay10, 'Plays the window’s last day; stops before matchday 20' + DECIDE, 'winter day 10, window-end')

  const youthDraft = P('youth-draft')
  check('next-window', youthDraft, YOUTH, 'youth draft, next-window')
  check('next-decision', youthDraft, null, 'youth draft, next-decision')
  check('season-end', youthDraft, 'Plays the youth draft and next season; stops at next season’s review, or sooner when a decision waits. Your manager makes the youth picks.', 'youth draft, season-end, with a club')
  check('season-end', youthDraft, YOUTH, 'youth draft, season-end, without a club', false)

  const matchday5 = P('matchday', null, 5)
  check('next-decision', matchday5, null, 'matchday 5 without a club, next-decision', false)
  check('season-end', matchday5, 'Plays 34 matchdays and the winter window; stops at the season review' + DECIDE, 'matchday 5 without a club, season-end', false)
  check('next-window', matchday5, 'Plays 15 matchdays; stops on the winter window’s first day' + DECIDE, 'matchday 5 without a club, next-window', false)

  check({ matchday: 25 }, matchday5, 'Plays 20 matchdays and the winter window; stops before matchday 25' + DECIDE, 'matchday 5 to matchday 25')
  check({ matchday: 6 }, matchday5, 'Plays matchday 5; stops before matchday 6' + DECIDE, 'matchday 5 to matchday 6')
  check({ matchday: 3 }, P('summer-window', 5), 'Plays the window’s 17 days left and 2 matchdays; stops before matchday 3' + DECIDE, 'summer day 5 to matchday 3')
  check({ matchday: 21 }, winterDay1, 'Plays the window’s 10 days left and matchday 20; stops before matchday 21' + DECIDE, 'winter day 1 to matchday 21')
  check({ matchday: 20 }, cupDay17, 'Plays the day’s cup matches, 2 matchdays and the winter window; stops before matchday 20' + DECIDE, 'cup day after 17 to matchday 20')

  for (const phase of [P('draft'), P('summary')]) {
    for (const target of TARGETS) check(target, phase, null, `${phase.name}, ${JSON.stringify(target)}`)
  }

  const checkChoices = (phase: PhaseView, club: boolean, expected: [string, string][], name: string): void => {
    assert.deepEqual(simulateChoices(phase, club).map(({ target, label }) => [target, label]), expected, name)
  }
  const SEASON_END: [string, string] = ['season-end', 'simulate.season-end']
  checkChoices(summerDay1, true, [['window-end', 'simulate.window-end'], SEASON_END], 'summer day 1, choices')
  checkChoices(matchday1, true, [['next-window', 'simulate.next-window'], SEASON_END], 'matchday 1, choices')
  checkChoices(matchday19, true, [['next-window', 'simulate.next-window'], SEASON_END], 'matchday 19, choices')
  checkChoices(winterDay1, true, [['window-end', 'simulate.window-end'], SEASON_END], 'winter day 1, choices')
  checkChoices(matchday20, true, [SEASON_END], 'matchday 20, choices')
  checkChoices(matchday20, false, [SEASON_END], 'matchday 20 without a club, choices')
  checkChoices(cupDay38, true, [SEASON_END], 'cup day after 38, choices')
  checkChoices(cupDay38, false, [SEASON_END], 'cup day after 38 without a club, choices')
  checkChoices(matchday5, false, [['next-window', 'simulate.next-window'], SEASON_END], 'matchday 5 without a club, choices')

  for (const text of texts) {
    assert.ok(!text.includes('{'), `placeholder left in "${text}"`)
    assert.ok(text.length < 200, `too long (${text.length}): "${text}"`)
  }
}
