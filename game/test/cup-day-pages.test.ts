// WM-262: the cup day as the newspaper and page 100 read it: the kick-off of the cup match and its clubs' table rows, the clones
// missing for the cup competition, and the kick-off row and cup label on page 100.
import assert from 'node:assert/strict'
import test from 'node:test'

import { LEAGUE, cupDayMatch, type ClubId } from '@football-reborn/engine'

import { leagueArea } from '../src/app/world-shape.ts'
import * as newsPage from '../src/components/news-page.ts'
import { COLS, rowText, type TtRow } from '../src/components/terminal.ts'
import type { Key } from '../src/i18n/en.ts'
import { clubNameText } from '../src/i18n/names.ts'
import { t } from '../src/i18n/t.ts'
import type { CloneNameView, ClubRowView, NewspaperView, NextCupView, StandingsView } from '../src/worker/protocol.ts'
import { cupCareer, openOn } from './cup-day-host-rows.ts'
import { resultOf } from './fixture.ts'

/** The kick-off view as the cup day reads it: a cup match with its competition, date, ground and referee. */
type CupKickoff = NonNullable<NewspaperView['kickoff']> & {
  cup: { cup: NextCupView['cup']; stage: NextCupView['stage']; date: number; neutral: boolean; referee: CloneNameView | null } | null
}

const cupName = (cup: NextCupView['cup']): string =>
  cup.kind === 'league'
    ? t('news.cup.league', { league: t(`league.genitive.${leagueArea(cup.league)}` as Key) })
    : t(`news.cup.continental-${cup.cup}` as Key)

/** the cup day's lead rows, read through a cast so the file loads while the app has no such function. */
const cupDayLeadRows = (newsPage as unknown as {
  cupDayLeadRows: (c: newsPage.PageContext, k: NonNullable<NewspaperView['kickoff']>) => TtRow[]
}).cupDayLeadRows

test('on the cup day the newspaper kick-off is the cup match, with both clubs\' table rows', async () => {
  const { md, before, day } = await cupCareer()
  const beforeHost = await openOn(before)
  const beforeView = resultOf<NewspaperView>(await beforeHost.query({ type: 'newspaper' }))
  assert.ok(beforeView.kickoff, 'the matchday has a kick-off')
  const beforeKick = beforeView.kickoff as CupKickoff
  assert.equal(beforeKick.cup, null)
  assert.equal(beforeKick.matchday, md)

  const h = await openOn(day)
  const s = h.host.session()!
  const user = s.world.userClubId as ClubId
  const match = cupDayMatch(s.world, user)
  assert.ok(match, 'the engine holds the cup match of the day')
  const nextCup = h.career.nextCup
  assert.ok(nextCup, 'the cup day has its cup match')
  const view = resultOf<NewspaperView>(await h.query({ type: 'newspaper' }))
  assert.ok(view.kickoff, 'the cup day has a kick-off')
  const k = view.kickoff as CupKickoff
  assert.ok(k.cup, 'the kick-off is the cup match')
  // the synthetic pack draws no referees: UI-931 reads the cup match's on the game's own pack
  assert.deepEqual(k.cup, { cup: nextCup.cup, stage: nextCup.stage, date: nextCup.date, neutral: match.neutral, referee: null })
  assert.equal(k.matchday, md)
  assert.equal(k.home, match.homeId === user)
  const opponent = match.homeId === user ? match.awayId : match.homeId
  assert.equal(k.own.clubId, user)
  assert.equal(k.opponent.clubId, opponent)
  const clubs = resultOf<{ clubs: ClubRowView[] }>(await h.query({ type: 'clubs' })).clubs
  for (const [row, clubId] of [[k.own, user], [k.opponent, opponent]] as const) {
    const division = clubs.find((c) => c.clubId === clubId)!.division
    const table = resultOf<StandingsView>(await h.query({ type: 'standings', division })).rows
    const at = table.find((r) => r.clubId === clubId)!
    assert.equal(row.position, at.position, `position of club ${clubId}`)
    assert.equal(row.points, at.points, `points of club ${clubId}`)
  }
})

test('on the cup day the newspaper lists the clones out for the cup competition, not the league\'s', async () => {
  const { day } = await cupCareer()
  const h = await openOn(day)
  const s = h.host.session()!
  const user = s.world.userClubId as ClubId
  const match = cupDayMatch(s.world, user)
  assert.ok(match, 'the engine holds the cup match of the day')
  const cup = match.k
  const mine = Object.values(s.world.clones)
    .filter((c) => c.clubId === user && c.injuredFor === 0 && (c.cards[LEAGUE]?.bans ?? 0) === 0 && (c.cards[cup]?.bans ?? 0) === 0)
    .sort((a, b) => a.id - b.id)
  assert.ok(mine.length >= 2, 'two fit clones of the user\'s with no ban')
  const [cupBanned, leagueBanned] = mine
  cupBanned.cards[cup] = { yellows: 0, bans: 1 }
  leagueBanned.cards[LEAGUE] = { yellows: 0, bans: 1 }
  const view = resultOf<NewspaperView>(await h.query({ type: 'newspaper' }))
  assert.ok(view.kickoff, 'the cup day has a kick-off')
  const out = new Map(view.kickoff.ownMissing.map((m) => [m.cloneId, m]))
  assert.equal(out.get(cupBanned.id)?.suspended, true)
  assert.equal(out.get(cupBanned.id)?.suspendedFor, 1)
  assert.equal(out.has(leagueBanned.id), false)
})

test('page 100 shows the cup match\'s kick-off and its cup label on the cup day', async () => {
  const { md, before, day } = await cupCareer()
  const beforeHost = await openOn(before)
  const beforeView = resultOf<NewspaperView>(await beforeHost.query({ type: 'newspaper' }))
  const clubs = resultOf<{ clubs: ClubRowView[] }>(await beforeHost.query({ type: 'clubs' })).clubs
  const ctx = { clubs, mode: 'clone' as const, userClubId: beforeHost.career.userClubId }
  const beforeRows = newsPage.newsRows(ctx, beforeView, '').map(rowText)
  assert.ok(beforeRows.some((r) => r.includes(`KICK-OFF · MATCHDAY ${md}`)), 'the matchday\'s kick-off')
  assert.equal(beforeRows.some((r) => r.includes('CUP MATCH')), false)

  const h = await openOn(day)
  const view = resultOf<NewspaperView>(await h.query({ type: 'newspaper' }))
  const rows = newsPage.newsRows(ctx, view, '').map(rowText)
  const at = rows.findIndex((r) => r.includes('KICK-OFF · CUP MATCH'))
  assert.equal(rows.filter((r) => r.includes('KICK-OFF · CUP MATCH')).length, 1, 'one cup kick-off row')
  assert.ok(at >= 0, 'the cup kick-off row')
  const nextCup = h.career.nextCup
  assert.ok(nextCup, 'the cup day has its cup match')
  const name = cupName(nextCup.cup).toUpperCase()
  assert.ok(rows[at + 1]?.includes(name), `the cup label row follows, naming ${name}`)
  assert.equal(rows.some((r) => r.includes('KICK-OFF · MATCHDAY')), false)
})

test('the cup day\'s lead names both clubs, the ground, the cup and the round', async () => {
  const { day } = await cupCareer()
  const h = await openOn(day)
  const view = resultOf<NewspaperView>(await h.query({ type: 'newspaper' }))
  assert.ok(view.kickoff, 'the cup day has a kick-off')
  const k = view.kickoff
  assert.ok(k.cup, 'the kick-off is the cup match')
  const clubs = resultOf<{ clubs: ClubRowView[] }>(await h.query({ type: 'clubs' })).clubs
  const ctx = { clubs, mode: 'clone' as const, userClubId: h.career.userClubId }
  const own = clubs.find((c) => c.clubId === k.own.clubId)
  const opponent = clubs.find((c) => c.clubId === k.opponent.clubId)
  assert.ok(own && opponent, 'both clubs are in the world')
  const ownName = clubNameText(own, 'clone')
  const opponentName = clubNameText(opponent, 'clone')
  const head = (rows: TtRow[]) => rows.filter((r) => r.key?.startsWith('hl:lead:cup-day:')).map((r) => rowText(r).trim()).join(' ')
  const stand = (rows: TtRow[]) => rows.filter((r) => r.key?.startsWith('sf:lead:cup-day:')).map((r) => rowText(r).trim()).join(' ')
  const all: TtRow[][] = []

  const rows = cupDayLeadRows(ctx, k)
  all.push(rows)
  const heads = rows.filter((r) => r.key?.startsWith('hl:lead:cup-day:'))
  const stands = rows.filter((r) => r.key?.startsWith('sf:lead:cup-day:'))
  assert.equal(rows.length, heads.length + stands.length, 'only the headline and the standfirst')
  assert.ok(heads.length > 0 && stands.length > 0, 'a headline and a standfirst')
  assert.deepEqual(rows.map((r) => r.key), [...heads.map((r) => r.key), ...stands.map((r) => r.key)], 'the headline then the standfirst')
  assert.deepEqual(heads.map((r) => r.key), heads.map((_, i) => `hl:lead:cup-day:${i}`), 'headline keys')
  assert.deepEqual(stands.map((r) => r.key), stands.map((_, i) => `sf:lead:cup-day:${i}`), 'standfirst keys')
  for (const r of heads) assert.deepEqual(r.segments.filter((s) => s.text.trim()).map((s) => s.ink), ['accent'], 'headline ink')
  for (const r of stands) assert.deepEqual(r.segments.filter((s) => s.text.trim()).map((s) => s.ink), ['text'], 'standfirst ink')
  const ground = k.cup.neutral ? `${ownName} plays ${opponentName} on neutral ground.`
    : k.home ? `${ownName} plays ${opponentName} at home.` : `${ownName} plays ${opponentName} away.`
  assert.equal(head(rows), ground)
  assert.equal(stand(rows), 'The match is played today: Calix Victorum, group match.')

  const homeRows = cupDayLeadRows(ctx, { ...k, home: true, cup: { ...k.cup, neutral: false } })
  const awayRows = cupDayLeadRows(ctx, { ...k, home: false, cup: { ...k.cup, neutral: false } })
  all.push(homeRows, awayRows)
  assert.equal(head(homeRows), `${ownName} plays ${opponentName} at home.`)
  assert.equal(head(awayRows), `${ownName} plays ${opponentName} away.`)

  const finalCup = { ...k.cup, cup: { kind: 'continental' as const, cup: 0 as const }, stage: 'final' as const, neutral: true }
  for (const home of [true, false]) {
    const neutralRows = cupDayLeadRows(ctx, { ...k, home, cup: finalCup })
    all.push(neutralRows)
    assert.equal(head(neutralRows), `${ownName} plays ${opponentName} on neutral ground.`)
    assert.equal(stand(neutralRows), 'The match is played today: Calix Victorum, final.')
  }

  assert.deepEqual(cupDayLeadRows(ctx, { ...k, cup: null }), [], 'no row without a cup match')
  for (const row of all.flat()) assert.ok([...rowText(row)].length <= COLS, `a row of ${rowText(row).length} columns`)
})
