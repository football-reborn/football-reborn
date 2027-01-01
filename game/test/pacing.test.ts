// The pacing action: Home's main action and the sixth tab read the same function, which names the phase's action, its short label
// for the tab, and what holds it: a decision first, then the lineup or the squad the action itself waits on.
import assert from 'node:assert/strict'
import test from 'node:test'

import { FRIENDLY } from '@football-reborn/engine'

import { lastPlayed, loanMatchdays, matchClubOf, opensPreMatch, pacingOf, simulateFrom } from '../src/app/pacing.ts'
import { FRIENDLY_COMPETITION, type CareerView, type Decision } from '../src/worker/protocol.ts'

const career = (phase: CareerView['phase'], decisions: Decision[] = [], lastCup: number | null = null): CareerView => ({
  kind: 'career', season: 1, phase, userClubId: 3, league: 0, division: 0, budgetK: 1000, nextFixture: null, nextCup: null, lastCup, followed: false, almanac: null, manager: null, board: null, sacking: null, moments: [],
  decisions, offers: [], version: 1, squadProblems: [], friendlies: [], areas: [0, 1, 2, 3], areaNames: ['', '', '', ''], secunda: true, lineupPolicy: 'balanced',
} as unknown as CareerView)
const matchday = { name: 'matchday', day: null, matchday: 4 } as CareerView['phase']
const summer = { name: 'summer-window', day: 3, matchday: null } as CareerView['phase']
const summary = { name: 'summary', day: null, matchday: null } as CareerView['phase']
const draft = { name: 'draft', day: null, matchday: null } as CareerView['phase']
const invalid: Decision = { kind: 'lineup-invalid', problems: [] }
const short: Decision = { kind: 'squad-short', role: 'D', short: 1 }
const illegal: Decision = { kind: 'squad-illegal', problems: [] }
const reply: Decision = { kind: 'negotiation-reply', negotiationId: 7 }
const youth: Decision = { kind: 'youth-pick', round: 0, pick: 2 }

test('each phase names its action and the tab\'s short label', () => {
  assert.deepEqual(pacingOf(career(matchday)), { id: 'play-matchday', label: 'home.play-matchday', short: 'tab.play', hold: null, waiting: 0 })
  assert.deepEqual(pacingOf(career(summer)), { id: 'advance-window-day', label: 'home.advance-window-day', short: 'tab.next-day', hold: null, waiting: 0 })
  assert.deepEqual(pacingOf(career(summary)), { id: 'continue', label: 'home.next-season', short: 'tab.next-season', hold: null, waiting: 0 })
  assert.equal(pacingOf(career(draft)).id, 'draft')
})

test('a decision holds every action; the lineup and the short squad hold the matchday, the illegal squad the window day', () => {
  assert.equal(pacingOf(career(matchday, [reply])).hold, 'decisions')
  assert.equal(pacingOf(career(matchday, [reply])).waiting, 1)
  assert.equal(pacingOf(career(summary, [youth])).hold, 'decisions')
  assert.equal(pacingOf(career(matchday, [invalid])).hold, 'lineup')
  assert.equal(pacingOf(career(matchday, [short])).hold, 'squad')
  assert.equal(pacingOf(career(summer, [illegal])).hold, 'squad')
  // the lineup and the squad keep their own guards and lines: they are not counted as waiting decisions
  assert.equal(pacingOf(career(matchday, [invalid, short])).waiting, 0)
  // a guard of another action holds nothing
  assert.equal(pacingOf(career(summer, [invalid])).hold, null)
  assert.equal(pacingOf(career(matchday, [illegal])).hold, null)
  // a decision comes before the action's own guard
  assert.equal(pacingOf(career(matchday, [invalid, reply])).hold, 'decisions')
})

test('Fixtures offers Simulate to here from the matchday after the next to play, and in a window from its first matchday', () => {
  assert.equal(simulateFrom(career(matchday)), 5)
  assert.equal(simulateFrom(career({ name: 'matchday', day: null, matchday: 37 })), 38)
  assert.equal(simulateFrom(career({ name: 'matchday', day: null, matchday: 38 })), null)
  // the window's days pass on the way, so the first matchday after the window is a target too
  assert.equal(simulateFrom(career(summer)), 1)
  assert.equal(simulateFrom(career({ name: 'winter-window', day: 4, matchday: null })), 20)
  for (const phase of [summary, draft, { name: 'youth-draft', day: null, matchday: null } as CareerView['phase']]) assert.equal(simulateFrom(career(phase)), null)
})

test('a matchday with a user match opens the pre-match; an open followed match is the action waiting, before any decision', () => {
  const md = (extra: Partial<CareerView> = {}, decisions: Decision[] = []) => ({ ...career(matchday, decisions), ...extra })
  const fixture = { matchday: 4, opponentId: 9, home: true, referee: null }
  assert.equal(opensPreMatch(md({ nextFixture: fixture })), true)
  // no fixture of the user's on the date, no club, or another phase: the action runs at once
  assert.equal(opensPreMatch(md()), false)
  assert.equal(opensPreMatch(md({ nextFixture: fixture, userClubId: null })), false)
  assert.equal(opensPreMatch({ ...career(summer), nextFixture: fixture }), false)
  // a decision still holds it, and the pre-match is not opened over it; the lineup and the short squad are the match's own guards,
  // which the pre-match shows with a key to fix them
  assert.equal(opensPreMatch(md({ nextFixture: fixture }, [reply])), false)
  assert.equal(opensPreMatch(md({ nextFixture: fixture }, [invalid])), true)
  assert.equal(opensPreMatch(md({ nextFixture: fixture }, [short])), true)
  // a match left midway: the tab returns to it, whatever waits
  assert.deepEqual(pacingOf(md({ nextFixture: fixture, followed: true }, [reply])), { id: 'match', label: 'home.match-open', short: 'tab.match', hold: null, waiting: 1 })
})

test('on a friendly day the user\'s friendly is the action until it is played, held by a decision only, and opens the pre-match', () => {
  const day5 = { name: 'summer-window', day: 5, matchday: null } as CareerView['phase']
  const friendlies = [{ day: 5, opponentId: 41, home: false, homeGoals: null, awayGoals: null, referee: null }, { day: 9, opponentId: 87, home: true, homeGoals: null, awayGoals: null, referee: null }]
  const on = (decisions: Decision[] = [], extra: Partial<CareerView> = {}) => ({ ...career(day5, decisions), friendlies, ...extra })
  assert.deepEqual(pacingOf(on()), { id: 'play-friendly', label: 'home.play-friendly', short: 'tab.play', hold: null, waiting: 0 })
  assert.equal(opensPreMatch(on()), true)
  // the illegal squad holds the window day, not the friendly; a decision holds both
  assert.equal(pacingOf(on([illegal])).hold, null)
  assert.equal(pacingOf(on([reply])).hold, 'decisions')
  assert.equal(opensPreMatch(on([reply])), false)
  // played, or on a day without one, the window day is the action again
  const played = [{ ...friendlies[0], homeGoals: 2, awayGoals: 1 }, friendlies[1]]
  assert.equal(pacingOf(on([], { friendlies: played })).id, 'advance-window-day')
  assert.equal(pacingOf({ ...career(summer), friendlies }).id, 'advance-window-day')
  // no club, no friendly of his
  assert.equal(pacingOf(on([], { userClubId: null })).id, 'advance-window-day')
  // the match screen knows a friendly by the engine's competition
  assert.equal(FRIENDLY_COMPETITION, FRIENDLY)
})

test('the last of the user\'s matches a step played opens its summary: the last league matchday, else the last friendly day', () => {
  const md = (n: number) => ({ name: 'matchday', day: null, matchday: n }) as CareerView['phase']
  const winter = { name: 'winter-window', day: 1, matchday: null } as CareerView['phase']
  const youthDraft = { name: 'youth-draft', day: null, matchday: null } as CareerView['phase']
  assert.deepEqual(lastPlayed(career(md(3)), career(md(4))), { kind: 'league', matchday: 3 })
  assert.deepEqual(lastPlayed(career(md(4)), career(winter)), { kind: 'league', matchday: 19 })
  assert.deepEqual(lastPlayed(career(md(38)), career(summary)), { kind: 'league', matchday: 38 })
  // the season summary's Continue runs the rollover: the youth draft opens the next season, where no match has been played
  assert.equal(lastPlayed(career(summary), { ...career(youthDraft), season: 2 }), null)
  assert.equal(lastPlayed(career(md(4)), career(md(4))), null)
  // a window day: the last friendly of his played since, none on a day without one
  const day = (n: number) => ({ name: 'summer-window', day: n, matchday: null }) as CareerView['phase']
  const friendlies = [{ day: 5, opponentId: 41, home: false, homeGoals: null, awayGoals: null, referee: null }, { day: 9, opponentId: 87, home: true, homeGoals: null, awayGoals: null, referee: null }]
  const played5 = [{ ...friendlies[0], homeGoals: 2, awayGoals: 1 }, friendlies[1]]
  const played9 = [played5[0], { ...friendlies[1], homeGoals: 0, awayGoals: 0 }]
  assert.deepEqual(lastPlayed({ ...career(day(5)), friendlies }, { ...career(day(5)), friendlies: played5 }), { kind: 'friendly', day: 5 })
  assert.deepEqual(lastPlayed({ ...career(day(4)), friendlies }, { ...career(day(10)), friendlies: played9 }), { kind: 'friendly', day: 9 })
  assert.equal(lastPlayed({ ...career(day(5)), friendlies: played5 }, { ...career(day(6)), friendlies: played5 }), null)
  // a run from the summer window to matchday 1 plays the friendlies, then no league match
  assert.deepEqual(lastPlayed({ ...career(day(10)), friendlies: played5 }, { ...career(md(1)), friendlies: played9 }), { kind: 'friendly', day: 9 })
  // without a club, no summary
  assert.equal(lastPlayed(career(md(3)), { ...career(md(4)), userClubId: null }), null)
})

test('the matchday after which the board sacks the user opens the summary of his match at the club that sacked him', () => {
  const md = (n: number) => ({ name: 'matchday', day: null, matchday: n }) as CareerView['phase']
  const youthDraft = { name: 'youth-draft', day: null, matchday: null } as CareerView['phase']
  const S = { season: 1, matchday: 14, clubId: 3, confidenceOutOf100: 0, place: 18, reasons: [] }
  assert.deepEqual(lastPlayed(career(md(14)), { ...career(md(15)), userClubId: null, sacking: S }), { kind: 'league', matchday: 14 })
  // a step after the sacking, still without a club, opens nothing
  assert.equal(lastPlayed({ ...career(md(15)), userClubId: null, sacking: S }, { ...career(md(16)), userClubId: null, sacking: S }), null)
  // a sacking at the season's review opens nothing by this rule
  assert.equal(lastPlayed(career(summary), { ...career(youthDraft), season: 2, userClubId: null, sacking: { ...S, matchday: null } }), null)
  assert.equal(matchClubOf(career(md(4)), 3), 3)
  assert.equal(matchClubOf({ ...career(md(15)), userClubId: null, sacking: S }, 14), 3)
  assert.equal(matchClubOf({ ...career(md(15)), userClubId: null, sacking: S }, 13), null)
  assert.equal(matchClubOf({ ...career(md(15)), userClubId: null, sacking: { ...S, season: 0 } }, 14), null)
  // WM-262: a sacking at the close of his cup day opens his cup match's summary, from the cup day or from a run over it
  const cupDay = (n: number) => ({ name: 'cup-day', day: null, matchday: n }) as CareerView['phase']
  const cup14 = { cup: { kind: 'league', league: 0 }, stage: 'last-16', date: 14, opponentId: 5, home: true, neutral: false } as CareerView['nextCup']
  assert.deepEqual(lastPlayed({ ...career(cupDay(14)), nextCup: cup14 }, { ...career(md(15)), userClubId: null, sacking: S }), { kind: 'cup', date: 14 })
  assert.deepEqual(lastPlayed({ ...career(md(14)), nextCup: cup14 }, { ...career(md(15)), userClubId: null, sacking: S }), { kind: 'cup', date: 14 })
  // his next cup date after another matchday: the league match's summary
  assert.deepEqual(lastPlayed({ ...career(md(14)), nextCup: { ...cup14!, date: 17 } }, { ...career(md(15)), userClubId: null, sacking: S }), { kind: 'league', matchday: 14 })
})

test('a run ends on the last match it played, on Sunday or on the cup day', () => {
  const day = (md: number, date = md, lastCup: number | null = null): CareerView => ({
    ...career({ name: 'cup-day', day: null, matchday: md } as CareerView['phase'], [], lastCup),
    nextCup: { cup: { kind: 'league', league: 0 }, stage: 'last-16', date, opponentId: 9, home: true, neutral: false },
  })
  const md = (n: number, lastCup: number | null = null) => career({ name: 'matchday', day: null, matchday: n } as CareerView['phase'], [], lastCup)
  const winter = (lastCup: number | null = null) => career({ name: 'winter-window', day: 1, matchday: null } as CareerView['phase'], [], lastCup)
  const summary = (lastCup: number | null = null) => career({ name: 'summary', day: null, matchday: null } as CareerView['phase'], [], lastCup)
  const youthDraft = (season: number, lastCup: number | null = null) => ({ ...career({ name: 'youth-draft', day: null, matchday: null } as CareerView['phase'], [], lastCup), season })
  assert.deepEqual(lastPlayed(md(4, 3), day(4, 4, 3)), { kind: 'league', matchday: 4 })
  assert.deepEqual(lastPlayed(day(4, 4, 3), md(5, 4)), { kind: 'cup', date: 4 })
  assert.deepEqual(lastPlayed(md(4, 3), md(5, 4)), { kind: 'cup', date: 4 })
  assert.deepEqual(lastPlayed(md(4, 3), md(7, 6)), { kind: 'cup', date: 6 })
  assert.deepEqual(lastPlayed(md(4, 3), md(8, 6)), { kind: 'league', matchday: 7 })
  assert.deepEqual(lastPlayed(md(6, 5), md(7, 5)), { kind: 'league', matchday: 6 })
  assert.equal(lastPlayed(day(4, 4, 3), { ...day(4, 4, 3), version: 2 }), null)
  assert.deepEqual(lastPlayed(day(19, 19, 17), winter(19)), { kind: 'cup', date: 19 })
  assert.deepEqual(lastPlayed(day(38, 38, 28), day(38, 39, 38)), { kind: 'cup', date: 38 })
  assert.deepEqual(lastPlayed(day(38, 39, 38), summary(39)), { kind: 'cup', date: 39 })
  assert.deepEqual(lastPlayed(md(38, 28), day(38, 39, 28)), { kind: 'league', matchday: 38 })
  assert.equal(lastPlayed(summary(39), youthDraft(2, null)), null)
  assert.equal(lastPlayed(md(3), { ...md(4), userClubId: null }), null)
  assert.deepEqual(lastPlayed(day(4), md(9)), { kind: 'league', matchday: 8 })
  assert.equal(simulateFrom(day(4)), 5)
  assert.equal(simulateFrom(day(38)), null)
})

test('on a cup day the action plays the cup match, held by its own guards, and opens its pre-match', () => {
  const onDay = (
    md: number, date = md,
    nextFixture: CareerView['nextFixture'] = { matchday: md + 1, opponentId: 9, home: true, referee: null },
    decisions: Decision[] = [], extra: Partial<CareerView> = {},
  ): CareerView => ({
    ...career({ name: 'cup-day', day: null, matchday: md } as CareerView['phase'], decisions),
    nextCup: {
      cup: date === 39 ? { kind: 'continental', cup: 0 } : { kind: 'league', league: 0 },
      stage: md === 38 ? 'final' : 'last-16', date, opponentId: 9, home: true, neutral: md === 38,
    },
    nextFixture,
    ...extra,
  })
  const day4 = onDay(4)
  assert.deepEqual(pacingOf(day4), { id: 'play-cup-day', label: 'home.play-cup-day', short: 'tab.play', hold: null, waiting: 0 })
  // a decision waiting holds it; the lineup and the short squad are the match's own guards; the illegal squad holds nothing
  assert.equal(pacingOf(onDay(4, 4, undefined, [reply])).hold, 'decisions')
  assert.equal(pacingOf(onDay(4, 4, undefined, [reply])).waiting, 1)
  assert.equal(pacingOf(onDay(4, 4, undefined, [invalid])).hold, 'lineup')
  assert.equal(pacingOf(onDay(4, 4, undefined, [short])).hold, 'squad')
  assert.equal(pacingOf(onDay(4, 4, undefined, [illegal])).hold, null)
  // it opens the pre-match, with the match's own guards too; a decision waiting or no club does not
  assert.equal(opensPreMatch(day4), true)
  assert.equal(opensPreMatch(onDay(4, 4, undefined, [invalid])), true)
  assert.equal(opensPreMatch(onDay(4, 4, undefined, [short])), true)
  assert.equal(opensPreMatch(onDay(4, 4, undefined, [reply])), false)
  assert.equal(opensPreMatch({ ...day4, userClubId: null }), false)
  // the league cup's final on date 38 and the continental final on date 39, both after matchday 38
  assert.equal(opensPreMatch(onDay(38, 38, null)), true)
  assert.equal(opensPreMatch(onDay(38, 39, null)), true)
})

test('loanMatchdays gives the league matchdays left to pay: the season in summer, the second half in winter, the rest from a matchday, none in the draft or the summary', () => {
  const md = (n: number) => ({ name: 'matchday', day: null, matchday: n }) as CareerView['phase']
  const winter = { name: 'winter-window', day: 1, matchday: null } as CareerView['phase']
  const cup = (n: number) => ({ name: 'cup-day', day: null, matchday: n }) as CareerView['phase']
  assert.equal(loanMatchdays(summer), 38)
  assert.equal(loanMatchdays(winter), 19)
  for (const n of [1, 2, 19, 20, 37, 38]) assert.equal(loanMatchdays(md(n)), 38 + 1 - n)
  assert.equal(loanMatchdays(cup(4)), 35)
  assert.equal(loanMatchdays(draft), 0)
  assert.equal(loanMatchdays(summary), 0)
  assert.equal(loanMatchdays(null), 0)
  assert.equal(loanMatchdays(undefined), 0)
})
