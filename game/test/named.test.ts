// a scorer once with his count, a club's name cut after a whole word, Transfers naming the club as Tables does, and Home's page 100
// without the issue's date line.
import assert from 'node:assert/strict'
import test from 'node:test'

import { answerText, dealLines, dealText, mastheadRows, type PageContext } from '../src/components/news-page.ts'
import { scorerLines } from '../src/components/scorers.ts'
import { fitWords, line, rowText } from '../src/components/terminal.ts'
import { formatDate, matchdayDate, summerDayDate, winterDayDate } from '../src/i18n/t.ts'
import { MATCHDAYS, WINDOW_DAYS, type AnswerView, type CloneId, type ClubId, type ClubRowView, type GoalView, type NewsIssueView, type TransferItemView } from '../src/worker/protocol.ts'

const nameOf = (firstName: string) => ({ firstName, dnaCode: 'TST', generation: 1, dnaName: null, dnaPrimeYear: null })
const goal = (cloneId: number | null, side: 'home' | 'away'): GoalView => ({ cloneId, name: cloneId === null ? null : nameOf(`P${cloneId}`), side, minute: 10, plus: 0, penalty: false, ownBy: null, ownName: null })

test('a side\'s scorers are one line each, in the order of each one\'s first goal, with the goals he scored', () => {
  const goals = [goal(7, 'home'), goal(9, 'away'), goal(8, 'home'), goal(7, 'home'), goal(null, 'home'), goal(null, 'home')]
  assert.deepEqual(scorerLines(goals, 'home').map((l) => [l.cloneId, l.goals]), [[7, 2], [8, 1], [null, 2]])
  assert.deepEqual(scorerLines(goals, 'home').map((l) => l.minutes.map((m) => m.minute)), [[10, 10], [10], [10, 10]])
  assert.deepEqual(scorerLines(goals, 'away').map((l) => [l.cloneId, l.goals]), [[9, 1]])
  assert.deepEqual(scorerLines([], 'home'), [])
})

test('a name that does not fit is cut after its last whole word that fits, with an ellipsis', () => {
  assert.equal(fitWords('Tremonia Carbonum', 17), 'Tremonia Carbonum')
  assert.equal(fitWords('Lugdunum Nebulae Fulgur', 20), 'Lugdunum Nebulae…')
  assert.equal(fitWords('Lugdunum Nebulae Fulgur', 16), 'Lugdunum…')
  assert.equal(fitWords('Lugdunum Nebulae', 6), 'Lugdu…')
})

const club = (clubId: number, name: string, shortName: string): ClubRowView => ({
  clubId, name, shortName, realName: null, league: 1, division: 1, heritage: 3, popularity: 3, primaryColour: '#123456', secondaryColour: '#ffffff',
})
const c: PageContext = { clubs: [club(1, 'Tremonia Carbonum', 'TRC'), club(2, 'Bonaeropolis Aurea Vetus', 'BAV')], mode: 'clone', userClubId: null }
const deal = (kind: TransferItemView['kind'], firstName: string, from = 1, to = 2): TransferItemView => ({
  season: 1, window: 'summer', day: 2, kind, cloneId: 5 as CloneId, fromClubId: from as ClubId, toClubId: to as ClubId, feeK: 9300, wageK: 20, years: 3,
  fromName: null, toName: null, name: nameOf(firstName), bidders: 1, joins: kind === 'pre-agreement' ? { window: 'winter', season: 1 } : null, end: null, refusal: null, waits: null, nextSeason: false,
})

test('Transfers names a deal\'s club by its name, whole, never by its short name; a line longer than its row wraps between words', () => {
  // the row holds 33 characters beside a fee of 4: "Djimi TST to " leaves 20 to the club
  const [whole, fee] = dealText(c, deal('purchase', 'Djimi', 2, 1))
  assert.equal(whole, 'Djimi TST to Tremonia Carbonum')
  assert.equal(rowText(line(whole, fee)).trim().startsWith(whole), true)
  // the club too long for the row stays whole, and the deal's line goes on in the row under it, its fee on the first
  const [long] = dealText(c, deal('purchase', 'Djimi'))
  assert.equal(long, 'Djimi TST to Bonaeropolis Aurea Vetus')
  const rows = dealLines(c, deal('purchase', 'Djimi'), 'd').map((r) => rowText(r).trim())
  assert.equal(rows.length, 2)
  assert.equal(rows[0].startsWith('Djimi TST to Bonaeropolis Aurea '), true)
  assert.equal(rows[0].endsWith(fee), true)
  assert.equal(rows[1], 'Vetus')
  assert.equal(dealText(c, deal('purchase', 'Maximiliano'))[0], 'Maximiliano TST to Bonaeropolis Aurea Vetus')
  assert.equal(dealText(c, deal('release', 'Al'))[0], 'Al TST released by Tremonia Carbonum')
  assert.equal(dealText(c, deal('release', 'Djimi'))[0], 'Djimi TST released by Tremonia Carbonum')
  assert.match(dealText(c, deal('pre-agreement', 'Maximiliano'))[0], /join Bonaeropolis Aurea Vetus in January$/)
  for (const kind of ['purchase', 'release', 'renewal', 'free-agent'] as const) {
    for (const r of dealLines(c, deal(kind, 'Maximiliano'), 'd')) assert.equal(rowText(r).includes('…'), false, `${kind}: ${rowText(r)}`)
  }
})

test('Home\'s page 100 says a sale of the user\'s clone fell through, the buyer, the clone and why, wrapped over rows with nothing cut', () => {
  const own: PageContext = { ...c, userClubId: 1 }
  const fell = (end: string | null): TransferItemView => ({ ...deal('fell-through', 'Djimi'), feeK: 9300, wageK: 0, years: 0, bidders: null, end: end as TransferItemView['end'] })
  assert.deepEqual(dealText(own, fell('refused')), ['Bonaeropolis Aurea Vetus\'s deal for Djimi TST fell through: the player would not join the club', ''])
  assert.equal(dealText(own, fell('budget-negative'))[0], 'Bonaeropolis Aurea Vetus\'s deal for Djimi TST fell through: its budget fell below zero')
  assert.equal(dealText(own, fell('no-replacement'))[0], 'Bonaeropolis Aurea Vetus\'s deal for Djimi TST fell through: the sale would leave you under a role\'s minimum and you signed no replacement by the last day, so the clone stays')
  // with the role the sale waited for, the line names it, its minimum (WM-41) and the last day of the window
  assert.equal(dealText(own, { ...fell('no-replacement'), waits: { role: 'P', window: 'summer', season: 1, place: false } })[0],
    `Bonaeropolis Aurea Vetus's deal for Djimi TST fell through: you signed no goalkeeper by ${formatDate(summerDayDate(1, WINDOW_DAYS.summer))}, and the sale would leave you under the minimum of 2, so the clone stays`)
  assert.ok(!dealLines(own, { ...fell('no-replacement'), waits: { role: 'F', window: null, season: 1, place: false } }, 'w').some((r) => rowText(r).includes('…')), 'nothing cut')
  assert.equal(dealText(own, fell(null))[0], 'Bonaeropolis Aurea Vetus\'s deal for Djimi TST fell through: the deal ended')
  const rows = dealLines(own, fell('refused'), 'f')
  assert.ok(rows.length >= 2, 'the line wraps')
  assert.equal(rows.map((r) => rowText(r).trim()).join(' '), dealText(own, fell('refused'))[0])
})

// an answer that the move waits for the seller's replacement names the role, its minimum (WM-41) and the last day; the end for want
// of one names them too
test('a purchase waiting for the seller\'s replacement names the role, its minimum and the last day, in plain sentences', () => {
  const answer = (over: Partial<AnswerView>): AnswerView => ({
    negotiationId: 7, kind: 'purchase', answer: 'waiting', end: null, refusal: null, cloneId: 41, name: nameOf('Djimi'), sellerId: 2, feeK: 9300,
    joins: null, waits: { role: 'D', window: 'winter', season: 1, place: false }, nextSeason: false, ...over,
  })
  const [waiting] = answerText(c, answer({}))
  assert.equal(waiting, `Djimi TST agrees terms. The move waits until Bonaeropolis Aurea Vetus signs a defender, because the minimum is 6. By ${formatDate(winterDayDate(1, WINDOW_DAYS.winter))}, or the deal falls through and Djimi TST stays.`)
  assert.ok(!waiting.includes(';'))
  const [ended] = answerText(c, answer({ answer: 'ended', end: 'no-replacement', waits: { role: 'F', window: null, season: 1, place: false } }))
  assert.equal(ended, `Your talks for Djimi TST end: Bonaeropolis Aurea Vetus signed no forward by ${formatDate(matchdayDate(1, MATCHDAYS))} and stays at the minimum of 4, so the deal fell through and the clone stays`)
})

test('Home\'s page 100 shows the issue\'s masthead without its date line; the archive keeps it', () => {
  const issue = { issue: 'window', season: 1, tag: 's1', number: 1, window: 'summer', day: 1, matchday: null } as unknown as NewsIssueView
  assert.deepEqual(mastheadRows('Mare Nostrum', issue, false).map((r) => r.key), ['masthead'])
  assert.ok(mastheadRows('Mare Nostrum', issue).some((r) => r.key?.startsWith('dateline')))
})
