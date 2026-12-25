// every decision the
// engine waits on blocks the commands that move the game on, and each has an answer always accepted. A renewal is no decision.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  applyCommand, buildDerived, buildPackIndex, createCareer, pendingDecisions, renewalPrompts, unsettled, worldHash,
  type Clone, type CloneId, type Command, type Session,
} from '../src/index.ts'
import { phaseAfterMatchday } from '../src/career.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const opts = (seed: string) => ({ seed, userClubId: pack.league.clubIds[0], ...testUser(pack) })

function summer(seed: string): Session {
  const s = createCareer(pack, opts(seed))
  assert.ok(!('error' in s))
  must(s, { type: 'auto-complete-draft' })
  assert.deepEqual(s.world.phase, { kind: 'summer-window', day: 1 })
  return s
}
function must(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type}: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
/** The command is rejected with `code` and changes nothing: world, journal and version. */
function refused(s: Session, cmd: Command, code: string) {
  const hash = worldHash(s.world), journal = s.journal.length, version = s.version
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} accepted`)
  assert.equal(r.rejection.code, code, JSON.stringify(r.rejection))
  assert.equal(worldHash(s.world), hash)
  assert.equal(s.journal.length, journal)
  assert.equal(s.version, version)
}
/** The answers a test gives to what blocks: walk away from a reply, the auto lineup, the emergency signing. */
function answerAll(s: Session) {
  for (let d = pendingDecisions(s)[0]; d; d = pendingDecisions(s)[0]) {
    if (d.kind === 'negotiation-reply') must(s, { type: 'walk-away', negotiationId: d.negotiationId })
    else if (d.kind === 'lineup-invalid') must(s, { type: 'auto-pick-lineup', rotation: false })
    else if (d.kind === 'squad-short') must(s, { type: 'auto-sign-emergency' })
    else assert.fail(`unexpected ${d.kind}`)
  }
}
/** One day on: the window day or the matchday, after answering what blocks. */
function day(s: Session) {
  answerAll(s)
  must(s, { type: s.world.phase.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
}
function toMatchday(s: Session, next: number) {
  while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === next)) day(s)
}
/** Contracts set by hand to end this season, for the user's first `n` clones that are no academy players and not yet ending. */
function expiring(s: Session, n: number) {
  const mine = Object.values(s.world.clones).filter((c) => c.clubId === s.world.userClubId && c.contract && !c.contract.academy).sort((a, b) => a.id - b.id)
  for (const c of mine.filter((x) => x.contract!.untilSeason > s.world.season).slice(0, Math.max(0, n - ending(s).length))) c.contract!.untilSeason = s.world.season
}
const ending = (s: Session) => Object.values(s.world.clones).filter((c) => c.clubId === s.world.userClubId && c.contract && !c.contract.academy && c.contract.untilSeason === s.world.season)

// a contract in its last season is never a decision; renewal talks open on any window day or matchday.
test('a contract in its last season is no decision; the window day and the matchday move on, and let-go is no command', () => {
  const s = summer('g16j-no-block')
  assert.ok(ending(s).length >= 1, 'the career starts with a contract in its last season')
  assert.ok(renewalPrompts(s).length >= 1)
  assert.deepEqual(pendingDecisions(s), [])
  must(s, { type: 'advance-window-day' })
  refused(s, { type: 'let-go', cloneId: ending(s)[0].id } as unknown as Command, 'invalid-command')
  toMatchday(s, 1)
  assert.ok(ending(s).length >= 1)
  day(s)
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 2 })
})

// this case read the old rule, under which matchday 3 held no market and a purchase on a matchday was refused
// `window-closed`. Now the AI clubs may open purchases on matchdays 1 and 2 and the user's purchase of a club's clone opens on a
// matchday; WM-92, WM-99: a free agent's signing opens on a matchday too.
test('renewal talks open on a matchday; the clone answers when the matchday is played; a free agent\'s signing opens on a matchday too', () => {
  const s = summer('g16j-matchday')
  toMatchday(s, 3)
  const user = s.world.userClubId!
  const mine = (n: { buyerId: number | null; sellerId: number | null }) => n.buyerId === user || n.sellerId === user
  assert.ok((s.world.market?.negotiations ?? []).every((n) => (n.kind === 'purchase' || n.kind === 'free-agent') && !mine(n) && n.openedOnMatchday === true),
    'matchday 3 holds only the AI clubs\' matchday talks')
  expiring(s, 4)
  const p = renewalPrompts(s).find((r) => !unsettled(s.world, s.world.clones[r.cloneId as CloneId]))!   // an unsettled clone refuses (WM-97)
  const free = Object.values(s.world.clones).find((c) => c.clubId === null && !c.contract?.academy)!
  assert.ok(free, 'the world holds a free agent on matchday 3')
  const cpWorld = structuredClone(s.world)
  const cp: Session = { pack, world: cpWorld, derived: buildDerived(cpWorld), journal: [], version: 0 }
  must(cp, { type: 'open-negotiation', cloneId: free.id, wageK: 50, years: 2 })
  const opened = cpWorld.market!.negotiations.at(-1)!
  assert.deepEqual({ kind: opened.kind, status: opened.status, turn: opened.turn, openedDay: opened.openedDay, openedOnMatchday: opened.openedOnMatchday },
    { kind: 'free-agent', status: 'open', turn: 'clone', openedDay: 3, openedOnMatchday: true })
  const others = Object.values(s.world.clones).filter((c) => c.clubId !== null && c.clubId !== user && !c.contract?.academy).sort((a, b) => a.id - b.id)
  const bought = others.find((c) => {
    const r = applyCommand(s, { type: 'open-negotiation', cloneId: c.id, feeK: 100 })
    assert.ok(r.ok || r.rejection.code !== 'window-closed', 'a purchase of a club\'s clone is not window-closed on a matchday')
    return r.ok
  })!
  assert.ok(bought, 'a purchase opens on a matchday')
  assert.equal(s.world.market!.negotiations.find((x) => x.cloneId === bought.id && x.buyerId === user)!.kind, 'purchase')
  must(s, { type: 'open-negotiation', cloneId: p.cloneId as CloneId, wageK: p.demandWageK, years: p.demandYears })
  const n = s.world.market!.negotiations.find((x) => x.cloneId === p.cloneId)!
  assert.equal(n.kind, 'renewal')
  assert.equal(n.turn, 'clone')
  assert.deepEqual(pendingDecisions(s), [])   // talks waiting on the clone block nothing
  assert.equal(renewalPrompts(s, p.cloneId as CloneId).length, 0)
  answerAll(s)
  must(s, { type: 'play-matchday' })
  const c = s.world.clones[p.cloneId as CloneId]
  assert.equal(c.contract!.renewalWageK, p.demandWageK, 'the demand met, the clone signs on the matchday played')
  const news = (s.world.news ?? []).filter((x) => x.kind === 'renewal' && x.cloneId === p.cloneId)
  assert.deepEqual(news.map((x) => [x.window, x.day]), [['season', 3]])
  // the purchases, the user's and the AI clubs', run on past the matchday; every renewal talk has ended
  assert.ok(s.world.market!.negotiations.filter((x) => x.kind === 'renewal').every((x) => x.status !== 'open'))
})

test('a renewal that ended opens again once the next matchday is played, with no season lock', () => {
  const s = summer('g16j-reopen')
  toMatchday(s, 2)
  expiring(s, 1)
  const [p] = renewalPrompts(s)
  const low: Command = { type: 'open-negotiation', cloneId: p.cloneId as CloneId, wageK: 3, years: p.demandYears }
  must(s, low)
  day(s)   // matchday 2 played: the clone walks away from an offer under half his demand (WM-97)
  // an AI club's purchase opened on matchday 1 or 2 may come before the renewal in the market's list
  assert.equal(s.world.market!.negotiations.find((x) => x.kind === 'renewal' && x.cloneId === p.cloneId)!.status, 'closed')
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 3 })
  refused(s, low, 'renewal-ended')
  assert.deepEqual(renewalPrompts(s, p.cloneId as CloneId), [])
  day(s)
  assert.deepEqual(s.world.phase, { kind: 'matchday', next: 4 })
  assert.equal(renewalPrompts(s, p.cloneId as CloneId).length, 1)
  must(s, low)
})

test('the last matchday closes open renewal talks; season-end opens none; an unrenewed clone leaves on a free', () => {
  // the row's own seed g16j-season-end; the board keeps the user (boardKeepsUser), so the sacking that moved it to g16j-season-end-4 no longer ends the walk
  const s = summer('g16j-season-end')
  while (!(s.world.phase.kind === 'matchday' && phaseAfterMatchday(s.world.phase.next).kind === 'season-end')) day(s)
  // WM-253: by the last matchday the AI clubs have signed some of the user's expiring clones on pre-contracts, and those
  // are renewed no more; the clone is the first ending whom his club may still renew and for whom a third of his demand is
  // still above WM-99's least wage of 3, a clone set to end with the season when none is left
  const renewable = (x: Clone) => (renewalPrompts(s, x.id)[0]?.demandWageK ?? 0) >= 9
  expiring(s, 1)
  if (!ending(s).some(renewable)) expiring(s, ending(s).length + 1)
  const c = ending(s).find(renewable)!
  const [p] = renewalPrompts(s, c.id)
  must(s, { type: 'open-negotiation', cloneId: c.id, wageK: Math.max(3, Math.floor(p.demandWageK / 3)), years: p.demandYears })
  answerAll(s)
  must(s, { type: 'play-matchday' })
  assert.equal(s.world.phase.kind, 'season-end')
  assert.equal(s.world.market, undefined)
  assert.equal(s.world.clones[c.id].contract!.renewalWageK, undefined)
  refused(s, { type: 'open-negotiation', cloneId: c.id, wageK: p.demandWageK, years: p.demandYears }, 'window-closed')
  must(s, { type: 'continue' })
  assert.notEqual(s.world.clones[c.id]?.clubId, s.world.userClubId)   // a free agent, or gone from the world
})

test('the renewal notice is in the market section of summer day 1 and of the issue that opens the winter window', () => {
  const s = summer('g16j-notice')
  const notices = () => (s.world.press?.issues ?? []).flatMap((i) => i.sections.flatMap((x) => x.items.map((it) => ({ key: i.key, section: x.id, it }))))
    .filter((x) => x.it.kind === 'contracts-ending')
  const byRole = (season: number) => ending(s).concat(Object.values(s.world.clones).filter((c) => c.clubId === s.world.userClubId && c.contract && !c.contract.academy && c.contract.untilSeason === season && season !== s.world.season))
    .filter((c) => c.contract!.untilSeason === season && c.contract!.renewalWageK === undefined)
    .sort((a, b) => 'PDMF'.indexOf(a.role) - 'PDMF'.indexOf(b.role) || a.id - b.id).map((c) => c.id)
  const first = notices()
  assert.equal(first.length, 1)
  assert.equal(first[0].section, 'market')
  assert.deepEqual(first[0].it, { kind: 'contracts-ending', untilSeason: s.world.season, cloneIds: byRole(s.world.season) })
  toMatchday(s, 19)
  answerAll(s)
  const want = [s.world.season, s.world.season + 1].map((y) => ({ y, ids: byRole(y) })).filter((x) => x.ids.length)
  must(s, { type: 'play-matchday' })
  assert.equal(s.world.phase.kind, 'winter-window')
  const winter = notices().slice(1)
  assert.deepEqual(winter.map((x) => x.it), want.map((x) => ({ kind: 'contracts-ending', untilSeason: x.y, cloneIds: x.ids })))
  assert.ok(winter.every((x) => x.key.kind === 'matchday' && x.section === 'market'))
})

test('a job offer or the pick of the next manager blocks play-matchday and open-match as it blocks the window day', () => {
  const s = summer('g16i-offer')
  while (s.world.phase.kind === 'summer-window') {
    for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') must(s, { type: 'walk-away', negotiationId: d.negotiationId })
    must(s, { type: 'advance-window-day' })
  }
  assert.equal(s.world.phase.kind, 'matchday')
  const club = s.world.userClubId!
  s.world.userClubId = null   // the state a sacking leaves (WM-134), set by hand
  s.world.noClub = { league: 0, offers: [{ offerId: 21, clubId: pack.league.clubIds[5] }] }
  refused(s, { type: 'play-matchday' }, 'pending-decisions')
  must(s, { type: 'decline-offer', offerId: 21 })
  assert.deepEqual(pendingDecisions(s), [])
  s.world.userClubId = club
  delete s.world.noClub
  s.world.retiredManager = s.world.userManager!
  refused(s, { type: 'play-matchday' }, 'pending-decisions')
  refused(s, { type: 'open-match' }, 'pending-decisions')
})

test('every decision a window raises has an answer the engine accepts, so no career locks', () => {
  // the row's own seed g16i-lock-1; the board keeps the user (boardKeepsUser), so the sacking that moved it to g16i-lock-5, g16i-lock-2 and g16i-lock-3 no longer ends the walk
  for (const seed of ['g16i-lock-1']) {
    const s = summer(seed)
    let steps = 0
    while (s.world.phase.kind !== 'season-end' && steps++ < 200) {
      for (let d = pendingDecisions(s)[0]; d && d.kind !== 'squad-illegal'; d = pendingDecisions(s)[0]) {
        if (d.kind === 'negotiation-reply') must(s, { type: 'walk-away', negotiationId: d.negotiationId })
        else if (d.kind === 'lineup-invalid') must(s, { type: 'auto-pick-lineup', rotation: false })
        else if (d.kind === 'squad-short') must(s, { type: 'auto-sign-emergency' })
        else assert.fail(`unexpected ${d.kind}`)
      }
      const ph = s.world.phase
      must(s, { type: ph.kind === 'matchday' ? 'play-matchday' : 'advance-window-day' })
    }
    assert.equal(s.world.phase.kind, 'season-end', seed)
  }
})
