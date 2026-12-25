// WM-280…WM-286: the boards' texts in the game's catalogue. UI-1011 walks every league objective in a four-league world (Liga Prima
// and Liga Secunda) and in a world without Liga Secunda, every cup objective, every sack reason kind, each board term at a
// negative, level and positive value, and the board news items (manager-sacked, board-worried and user-sacked at a matchday and at
// the review) over every variant; each text exists, fills its placeholders and leaves no key or undefined behind. UI-1013 checks
// the objective words (no "a place from 1 to"; short "top N", long "finish in the top N") and Home's Season objectives line, with
// each cup objective and with none.
import assert from 'node:assert/strict'

import type { BoardTerms, LevelReached, ObjectiveLevel, SackReason } from '@football-reborn/engine'

import { cupObjectiveText, objectiveShort, objectiveText, reasonText, seasonObjectivesText, termText } from '../src/components/board-text.ts'
import type { Key } from '../src/i18n/en.ts'
import { t } from '../src/i18n/t.ts'
import { itemText, type TextContext } from '../src/news/templates.ts'
import { useCareer } from '../src/stores/career.ts'
import type { CareerView, CloneNameView, ClubRowView, NewsClubNameView, NewsIssueView, NewsItemView } from '../src/worker/protocol.ts'

/** A text that exists, is not empty, and has neither a placeholder nor an undefined left in it. */
function ok(text: string | null, what: string): string {
  assert.ok(typeof text === 'string' && text.length > 0, `${what}: empty text`)
  assert.ok(!text.includes('{'), `${what}: placeholder left in "${text}"`)
  assert.ok(!text.includes('undefined'), `${what}: undefined in "${text}"`)
  return text
}

const clubRow = (clubId: number, name: string, shortName: string): ClubRowView => ({
  clubId, name, shortName, realName: null, league: 0, division: clubId, heritage: 50, popularity: 100,
  primaryColour: '#000000', secondaryColour: '#ffffff',
})

const CLUBS: ClubRowView[] = [clubRow(0, 'Aurora Nova', 'AUN'), clubRow(1, 'Borealis Vale', 'BOV')]
const CTX: TextContext = { clubs: CLUBS, mode: 'clone', userClubId: 0 }

const CLUB_NAME: NewsClubNameView = { name: 'Aurora Nova', shortName: 'AUN', realName: null }
const COACH_NAME: CloneNameView = { firstName: 'Aster', dnaCode: 'XYZ', generation: 1, dnaName: null, dnaPrimeYear: null }

const TERMS: (keyof BoardTerms)[] = ['results', 'place', 'fans', 'money']
const CUP_OBJECTIVES = ['quarter-final', 'semi-final', null] as const
const TAGS = Array.from({ length: 12 }, (_, i) => `t${i + 1}`)
/** WM-280: the lowest place that meets each league level in a division of 20 clubs. */
const PLACES = [1, 3, 10, 17]

const inSeasonReasons: SackReason[] = [
  { kind: 'results', points: -12 },
  { kind: 'place', points: -7 },
  { kind: 'fans', points: -4 },
  { kind: 'money', points: -2 },
]
const reviewReasons: SackReason[] = [
  { kind: 'league-objective', objective: 2, reached: 4 },
  { kind: 'relegated' },
  { kind: 'cup-objective', objective: 'semi-final' },
  { kind: 'budget' },
  { kind: 'wages' },
]

const issueOf = (tag: string, issue: 'matchday' | 'review', matchday: number | null): Pick<NewsIssueView, 'season' | 'tag' | 'matchday' | 'window' | 'issue'> =>
  ({ season: 1, tag, matchday, window: null, issue })

/** UI-1011: the boards' texts all exist and fill every placeholder. */
export function ui1011(): void {
  const saved = useCareer.getState().career
  const worlds = [
    { name: 'four-league world', areas: [0, 1, 2, 3], secunda: true },
    { name: 'one-tier world', areas: [0, 1, 2, 3], secunda: false },
  ]
  try {
    for (const world of worlds) {
      useCareer.setState({ career: { areas: world.areas, secunda: world.secunda } as unknown as CareerView })

      for (const division of [0, 1]) {
        for (let level = 0; level <= 3; level++) {
          const objective = level as ObjectiveLevel
          ok(objectiveText(objective, PLACES[level], division), `${world.name}, division ${division}, level ${level}: objectiveText`)
          ok(objectiveShort(objective, PLACES[level], division), `${world.name}, division ${division}, level ${level}: objectiveShort`)
        }
      }

      for (const cup of CUP_OBJECTIVES) ok(cupObjectiveText(cup), `${world.name}, cup ${String(cup)}: cupObjectiveText`)

      const reasons: SackReason[] = [
        ...inSeasonReasons,
        ...reviewReasons,
        { kind: 'cup-objective', objective: 'quarter-final' },
        ...Array.from({ length: 4 }, (_, objective) => Array.from({ length: 5 }, (_, reached) => ({
          kind: 'league-objective' as const, objective: objective as ObjectiveLevel, reached: reached as LevelReached,
        }))).flat(),
      ]
      for (const division of [0, 1]) {
        for (const reason of reasons) ok(reasonText(reason, division, 20), `${world.name}, division ${division}, reason ${JSON.stringify(reason)}: reasonText`)
      }

      for (const term of TERMS) {
        for (const value of [-3, 0, 3]) ok(termText(term, value), `${world.name}, term ${term} at ${value}: termText`)
      }

      const items: { label: string; item: NewsItemView; issue: 'matchday' | 'review'; matchday: number | null; parts: ('headline' | 'standfirst')[] }[] = [
        {
          label: 'manager-sacked at matchday 12', issue: 'matchday', matchday: 12, parts: ['headline'],
          item: { kind: 'manager-sacked', key: 'manager-sacked:0:7', clubId: 0, club: CLUB_NAME, coachId: 7, coach: COACH_NAME, matchday: 12, reasons: inSeasonReasons },
        },
        {
          label: 'manager-sacked at the review', issue: 'review', matchday: null, parts: ['headline'],
          item: { kind: 'manager-sacked', key: 'manager-sacked:0:7', clubId: 0, club: CLUB_NAME, coachId: 7, coach: COACH_NAME, matchday: null, reasons: reviewReasons },
        },
        {
          label: 'board-worried', issue: 'matchday', matchday: 12, parts: ['headline'],
          item: { kind: 'board-worried', key: 'board-worried:0', clubId: 0, club: CLUB_NAME },
        },
        {
          label: 'user-sacked at matchday 12', issue: 'matchday', matchday: 12, parts: ['headline', 'standfirst'],
          item: { kind: 'user-sacked', key: 'user-sacked', clubId: 0, club: CLUB_NAME, matchday: 12, reasons: inSeasonReasons },
        },
        {
          label: 'user-sacked at the review', issue: 'review', matchday: null, parts: ['headline', 'standfirst'],
          item: { kind: 'user-sacked', key: 'user-sacked', clubId: 0, club: CLUB_NAME, matchday: null, reasons: reviewReasons },
        },
      ]
      for (const { label, item, issue, matchday, parts } of items) {
        for (const part of parts) {
          for (const tag of TAGS) {
            const text = itemText(CTX, issueOf(tag, issue, matchday), item, part)
            ok(text, `${world.name}, ${label}, ${part}, tag ${tag}: itemText`)
          }
        }
      }
    }
  } finally {
    useCareer.setState({ career: saved })
  }
}

/** UI-1013: no objective says "a place from 1 to"; the short forms read "top N", the long forms "finish in the top N", and Home's
 *  Season objectives line joins the league and the cup. */
export function ui1013(): void {
  const saved = useCareer.getState().career
  const worlds = [
    { name: 'four-league world', areas: [0, 1, 2, 3], secunda: true },
    { name: 'one-tier world', areas: [0, 1, 2, 3], secunda: false },
  ]
  try {
    for (const world of worlds) {
      useCareer.setState({ career: { areas: world.areas, secunda: world.secunda } as unknown as CareerView })

      const keys = [
        'board.objective.0', 'board.objective.1', 'board.objective.1.secunda', 'board.objective.2',
        'board.objective.3', 'board.objective.3.secunda', 'board.objective.3.none',
        'board.objective-short.0', 'board.objective-short.1', 'board.objective-short.1.secunda', 'board.objective-short.2',
        'board.objective-short.3', 'board.objective-short.3.secunda', 'board.objective-short.3.none',
      ] as const
      for (const key of keys) {
        const text = t(key as Key, { place: 17 })
        assert.doesNotMatch(text, /place from/i, `${world.name}, ${key}: "a place from"`)
      }

      for (const division of [0, 1]) {
        for (let level = 0; level <= 3; level++) {
          const objective = level as ObjectiveLevel
          for (const place of PLACES) {
            const long = objectiveText(objective, place, division)
            const short = objectiveShort(objective, place, division)
            assert.doesNotMatch(long, /place from/i, `${world.name}, division ${division}, level ${level}, place ${place}: objectiveText`)
            assert.doesNotMatch(short, /place from/i, `${world.name}, division ${division}, level ${level}, place ${place}: objectiveShort`)
            if (level > 0) assert.match(long, /finish in the top/i, `${world.name}, division ${division}, level ${level}, place ${place}: objectiveText`)
          }
        }
      }

      if (!world.secunda) {
        assert.equal(t('board.objective.1.secunda', { place: 3 }), 'Win promotion: finish in the top 3')
        assert.equal(t('board.objective.2', { place: 10 }), 'Finish in the top half (top 10)')
        assert.equal(t('board.objective.3', { place: 17 }), 'Avoid relegation: finish in the top 17')
        assert.equal(t('board.objective.3.secunda', { place: 17 }), 'Stay in the world: finish in the top 17')
        assert.equal(t('board.objective.3.none', { place: 17 }), 'Finish in the top 17')
        assert.equal(t('board.objective.1', { place: 3 }), 'Finish in the top 3')
        assert.equal(t('board.objective-short.3.none', { place: 17 }), 'top 17')

        assert.equal(objectiveShort(3, 17, 0), 'top 17')
        assert.equal(objectiveText(3, 17, 0), 'Finish in the top 17')
        assert.equal(seasonObjectivesText({ league: 3, place: 17, cup: 'quarter-final' }, 0), 'League: top 17 · Cup: quarter-finals')
        assert.equal(seasonObjectivesText({ league: 3, place: 17, cup: 'semi-final' }, 0), 'League: top 17 · Cup: semi-finals')
        assert.equal(seasonObjectivesText({ league: 3, place: 17, cup: null }, 0), 'League: top 17')
        assert.equal(reasonText({ kind: 'league-objective', objective: 3, reached: 4 }, 0, 20), 'the league objective missed (top 17)')
      } else {
        assert.equal(objectiveText(1, 3, 1), 'Win promotion: finish in the top 3')
        assert.equal(objectiveText(3, 17, 1), 'Stay in the world: finish in the top 17')
      }
    }
  } finally {
    useCareer.setState({ career: saved })
  }
}
