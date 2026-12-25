// T3 (THREATS.md): invalid commands through the engine API are rejected and leave the world, the
// journal and the session version untouched. Run through the security flow (scripts/security.ts).
import { clubsChanged } from '../src/club-index.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  NEUTRAL_TACTICS, WM39, WM41, ambitionZ, applyCommand, autoLineup, buildDerived, buildPackIndex, createCareer, draftTurn, fundamentalValue, nextStep, pendingDecisions, runQuery, worldHash,
  type CloneId, type Command, type Lineup, type Query, type Session, type Tactics,
} from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const career = (): Session => createCareer(pack, { seed: 't3', userClubId: pack.league.clubIds[2], ...testUser(pack) }) as Session

function refused(s: Session, cmd: unknown, code?: string): void {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd as Command)
  assert.ok(!r.ok, `accepted: ${JSON.stringify(cmd)}`)
  if (code) assert.equal(r.rejection.code, code)
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before)
}
// AI clubs bid for the user's surplus clones from season 1 and a bid waiting for him holds the window's advance (GQ-9);
// the user turns each bid down before the next window day, as the other test careers do.
function declineBids(s: Session): void {
  for (const d of pendingDecisions(s)) {
    if (d.kind !== 'negotiation-reply' || s.world.market?.negotiations.find((n) => n.id === d.negotiationId)?.sellerId !== s.world.userClubId) continue
    assert.ok(applyCommand(s, { type: 'walk-away', negotiationId: d.negotiationId }).ok)
  }
}
function inMatchday(): { s: Session; lineup: Lineup } {
  const s = career()
  applyCommand(s, { type: 'auto-complete-draft' })
  for (let d = 0; d < 21; d++) { declineBids(s); applyCommand(s, { type: 'advance-window-day' }) }
  return { s, lineup: autoLineup(s.world, s.derived, s.world.userClubId!, s.world.seasonState.divisions[0].leagueMeans!, { rotation: false }) }
}

// A user without a club at summer-window day 1 with one open offer, the state a sacking leaves (WM-134, WM-135), set by
// hand: the fixture's one division has no leaving place.
function withoutClub(): Session {
  const s = career()
  applyCommand(s, { type: 'auto-complete-draft' })
  s.world.userClubId = null
  s.world.noClub = { league: 0, offers: [{ offerId: 12, clubId: pack.league.clubIds[5] }, { offerId: 13, clubId: pack.league.clubIds[6] }] }
  return s
}

test('T3: every club command without a club is rejected no-club and the world is unchanged', () => {
  const s = withoutClub()
  const free = Object.values(s.world.clones).find((c) => c.clubId === null)!.id
  const club: unknown[] = [
    { type: 'draft-pick', cloneId: free }, { type: 'auto-draft-pick' }, { type: 'auto-complete-draft' }, { type: 'redraw-squad' },
    { type: 'set-lineup', lineup: { formation: '4-4-2', starters: [] } }, { type: 'set-lineup' }, { type: 'auto-pick-lineup', rotation: true },
    { type: 'auto-pick-lineup' }, { type: 'set-tactics', tactics: NEUTRAL_TACTICS }, { type: 'set-tactics', tactics: 'max' }, { type: 'play-friendly' },
    { type: 'draft-youth', cloneId: free }, { type: 'draft-youth', cloneId: '1' }, { type: 'auto-draft-youth' },
    { type: 'release-clone', cloneId: free }, { type: 'release-clone', cloneId: 'x' },
    { type: 'end-loan', cloneId: free }, { type: 'end-loan', cloneId: 'x' },
    { type: 'open-negotiation', cloneId: free, wageK: 50, years: 2 }, { type: 'open-negotiation', cloneId: -1, feeK: Number.NaN }, { type: 'open-negotiation' },
    { type: 'counter', negotiationId: 1, feeK: 5 }, { type: 'counter', negotiationId: 'x' }, { type: 'accept', negotiationId: 1 }, { type: 'walk-away', negotiationId: 1 },
    { type: 'set-takers', takers: { penalty: [], freeKick: [], corner: [] } }, { type: 'set-takers' }, { type: 'sign-emergency', cloneId: free },
    { type: 'sign-emergency', cloneId: 'x' }, { type: 'auto-sign-emergency' },
  ]
  for (const cmd of club) refused(s, cmd, 'no-club')
})

test('T3: a release of an unknown clone, another club\'s clone or one that breaks a minimum is rejected and the world is unchanged', () => {
  refused(career(), { type: 'release-clone', cloneId: 1 }, 'wrong-phase')   // the draft
  const s = career()
  applyCommand(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  const other = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== user)!.id
  const free = Object.values(w.clones).find((c) => c.clubId === null)!.id
  for (const cloneId of [w.nextCloneId, -1, other, free]) refused(s, { type: 'release-clone', cloneId }, 'release-not-allowed')
  for (const cloneId of [1.5, '3', null, undefined, { cloneId: 3 }]) refused(s, { type: 'release-clone', cloneId }, 'invalid-command')
  const eligible = () => Object.values(w.clones).filter((c) => c.clubId === user && w.season - c.birthSeason >= WM39.eligibleAge).sort((a, b) => a.id - b.id)
  const above = (role: string) => eligible().filter((c) => c.role === role).length > WM41.roleMin[role as keyof typeof WM41.roleMin]
  for (const c of eligible()) if (eligible().length > WM41.min && above(c.role)) assert.ok(applyCommand(s, { type: 'release-clone', cloneId: c.id }).ok)
  assert.equal(eligible().length, WM41.min)
  for (const c of eligible()) refused(s, { type: 'release-clone', cloneId: c.id }, 'release-not-allowed')
})

test('T3: an end-loan of a clone not on loan at the user is rejected and the world is unchanged', () => {
  refused(career(), { type: 'end-loan', cloneId: 1 }, 'wrong-phase')   // the draft
  const s = career()
  applyCommand(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  const own = Object.values(w.clones).find((c) => c.clubId === user)!.id
  const other = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== user)!.id
  const free = Object.values(w.clones).find((c) => c.clubId === null)!.id
  for (const cloneId of [w.nextCloneId, -1]) refused(s, { type: 'end-loan', cloneId }, 'unknown-clone')
  for (const cloneId of [own, other, free]) refused(s, { type: 'end-loan', cloneId }, 'not-on-loan-here')
  for (const cloneId of [1.5, '3', null, undefined, { cloneId: 3 }]) refused(s, { type: 'end-loan', cloneId }, 'invalid-command')
})

test('T3: an unknown or closed job offer is rejected and the world is unchanged', () => {
  refused(career(), { type: 'accept-offer', offerId: 12 }, 'unknown-offer')   // no offer is open while the user has a club
  const s = withoutClub()
  for (const offerId of [99, -1, 12.5, '12', null, { offerId: 12 }, undefined]) {
    refused(s, { type: 'accept-offer', offerId }, 'unknown-offer')
    refused(s, { type: 'decline-offer', offerId }, 'unknown-offer')
  }
  assert.ok(applyCommand(s, { type: 'decline-offer', offerId: 12 }).ok)
  refused(s, { type: 'accept-offer', offerId: 12 }, 'unknown-offer')
  refused(s, { type: 'decline-offer', offerId: 12 }, 'unknown-offer')
  refused(s, { type: 'advance-window-day' }, 'pending-decisions')
})

test('T3: commands in the wrong phase are rejected and the world is unchanged', () => {
  const s = career()
  refused(s, { type: 'play-matchday' }, 'wrong-phase')
  refused(s, { type: 'advance-window-day' }, 'wrong-phase')
  refused(s, { type: 'auto-pick-lineup', rotation: true }, 'wrong-phase')
  const { s: m } = inMatchday()
  refused(m, { type: 'advance-window-day' }, 'wrong-phase')
  refused(m, { type: 'auto-draft-pick' }, 'wrong-phase')
})

test('T3: a lineup with an unknown clone is rejected and the world is unchanged', () => {
  const { s, lineup } = inMatchday()
  refused(s, { type: 'set-lineup', lineup: { ...lineup, starters: [...lineup.starters.slice(0, 10), 999999] } }, 'lineup-invalid')
  refused(s, { type: 'set-lineup', lineup: { ...lineup, starters: [...lineup.starters.slice(0, 10), -1.5] } }, 'lineup-invalid')
})

test('T3: malformed benches, takers and emergency signings are rejected and the world is unchanged', () => {
  const { s, lineup } = inMatchday()
  for (const bench of ['all', [1.5], [-1], [Number.NaN], null, [{}]]) refused(s, { type: 'set-lineup', lineup: { ...lineup, bench } }, 'lineup-invalid')
  for (const takers of [undefined, 'all', { penalty: [1.5], freeKick: [], corner: [] }, { penalty: [], freeKick: [] }, { penalty: [], freeKick: [], corner: {} }]) {
    refused(s, { type: 'set-takers', takers }, 'takers-invalid')
  }
  for (const cloneId of [undefined, 'x', 1.5, -1]) refused(s, { type: 'sign-emergency', cloneId }, 'wrong-phase')
  refused(s, { type: 'auto-sign-emergency' }, 'wrong-phase')   // no club short of 11
})

test('T3: illegal lineups are rejected and the world is unchanged', () => {
  const { s, lineup } = inMatchday()
  const w = s.world, club = w.userClubId
  const foreign = Object.values(w.clones).find((c) => c.clubId !== club && c.clubId !== null)!.id
  // DEC-97: a fit academy clone may stand in the user's lineup; an injured one may not, as any other
  const kid = Object.values(w.clones).find((c) => c.clubId === club && w.season - c.birthSeason < 16)!.id
  w.clones[kid].injuredFor = 2
  const cases: Lineup[] = [
    { ...lineup, starters: lineup.starters.slice(0, 10) },
    { ...lineup, starters: [...lineup.starters, lineup.starters[0]] },
    { ...lineup, starters: [...lineup.starters.slice(0, 10), lineup.starters[1]] },
    { ...lineup, starters: [...lineup.starters.slice(0, 10), foreign] },
    { ...lineup, starters: [...lineup.starters.slice(0, 10), kid] },
    { ...lineup, formation: '6-3-1' as Lineup['formation'] },
  ]
  for (const l of cases) refused(s, { type: 'set-lineup', lineup: l }, 'lineup-invalid')
  w.clones[lineup.starters[3]].injuredFor = 2
  refused(s, { type: 'set-lineup', lineup }, 'lineup-invalid')
  refused(s, { type: 'set-lineup', lineup: null }, 'lineup-invalid')
})

test('T3: tactics outside WM-53 are rejected and the world is unchanged', () => {
  const { s } = inMatchday()
  const N = NEUTRAL_TACTICS
  for (const t of [{ ...N, tempo: 0 }, { ...N, width: 6 }, { ...N, pressing: 3.5 }, { ...N, lineHeight: Infinity }, { ...N, passingStyle: 0 }, { tempo: 3, width: 3, pressing: 3, lineHeight: 3 }, { ...N, tempo: '3' }, { tempo: 3 }, null]) {
    refused(s, { type: 'set-tactics', tactics: t as unknown as Tactics }, 'invalid-tactics')
  }
})

test('T3: a draft pick out of turn or outside the round is rejected and the world is unchanged', () => {
  const s = career()
  const phase = s.world.phase as Extract<Session['world']['phase'], { kind: 'draft' }>
  const t = draftTurn(s.world, phase.draft)!
  const drafted = Object.values(s.world.clones).find((c) => c.clubId !== null)!.id
  const otherRole = Object.values(s.world.clones).find((c) => c.clubId === null && c.role !== t.role)!.id
  refused(s, { type: 'draft-pick', cloneId: drafted }, 'not-in-round')
  refused(s, { type: 'draft-pick', cloneId: otherRole }, 'not-in-round')
  refused(s, { type: 'draft-pick', cloneId: 123456 as CloneId }, 'not-in-round')
  refused(s, { type: 'draft-pick', cloneId: '1' }, 'not-in-round')
  s.world.phase = { kind: 'draft', draft: { ...t.state, cursor: { ...t.state.cursor, turn: (t.state.cursor.turn + 1) % 20 } } }
  refused(s, { type: 'draft-pick', cloneId: t.options[0] }, 'not-your-turn')
  refused(s, { type: 'auto-draft-pick' }, 'not-your-turn')
})

test('T3: an unknown command type is rejected and the world is unchanged', () => {
  const s = career()
  for (const cmd of [{ type: 'set-budget', amount: 1e9 }, { type: '__proto__' }, { type: 'constructor' }, 42, undefined]) refused(s, cmd, 'invalid-command')
})

test('T3: a youth pick out of turn or of a non-prospect is rejected and the world is unchanged', () => {
  const s = career()
  refused(s, { type: 'draft-youth', cloneId: 1 }, 'wrong-phase')
  refused(s, { type: 'auto-draft-youth' }, 'wrong-phase')
  refused(s, { type: 'continue' }, 'wrong-phase')
  applyCommand(s, { type: 'auto-complete-draft' })
  for (let step = nextStep(s, 'season-end'); !('stop' in step && step.stop !== 'decision'); step = nextStep(s, 'season-end')) {
    if ('stop' in step) for (const d of pendingDecisions(s)) assert.ok(d.kind === 'negotiation-reply' && applyCommand(s, { type: 'walk-away', negotiationId: d.negotiationId }).ok, d.kind)
    else applyCommand(s, step)
  }
  refused(s, { type: 'draft-youth', cloneId: 1 }, 'wrong-phase')
  refused(s, { type: 'auto-draft-youth' }, 'wrong-phase')
  assert.ok(applyCommand(s, { type: 'continue' }).ok)
  const phase = s.world.phase
  assert.ok(phase.kind === 'season-end' && phase.stage.name === 'youth-draft')
  const own = Object.values(s.world.clones).find((c) => c.clubId === s.world.userClubId)!.id
  for (const id of [own, 999999, -1, 1.5, '1', null]) refused(s, { type: 'draft-youth', cloneId: id }, 'not-a-prospect')
  refused(s, { type: 'continue' }, 'wrong-phase')
  const draft = phase.stage.draft
  const other = draft.order.findIndex((k, i) => k !== s.world.userClubId && i !== draft.pick)
  s.world.phase = { kind: 'season-end', stage: { name: 'youth-draft', draft: { ...draft, pick: other } } }
  refused(s, { type: 'draft-youth', cloneId: draft.prospects[0] }, 'not-your-turn')
  refused(s, { type: 'auto-draft-youth' }, 'not-your-turn')
})

// At summer-window day 1 of the fixture: another club's clone, a free agent and one of the user's clones with seasons left.
function inWindow() {
  const s = career()
  applyCommand(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  const eligible = (c: { birthSeason: number }) => w.season - c.birthSeason >= WM39.eligibleAge
  const other = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== user && eligible(c) && c.marketValueK >= 100 && c.marketValueK < 10000)!
  const free = Object.values(w.clones).find((c) => c.clubId === null && eligible(c))!
  const own = Object.values(w.clones).find((c) => c.clubId === user && eligible(c) && c.contract!.untilSeason > w.season)!
  return { s, other, free, own }
}

test('T3: negotiation commands with bad amounts or lengths are rejected and the world is unchanged', () => {
  const { s, other, free } = inWindow()
  for (const feeK of [-1, 0, Number.NaN, 1.5, 1000001, Infinity, -Infinity, '100', null, undefined, { feeK: 5 }]) {
    refused(s, { type: 'open-negotiation', cloneId: other.id, feeK }, 'invalid-amount')
  }
  for (const wageK of [2, -10, Number.NaN, 2.5, 1000001, Infinity, '50', null]) refused(s, { type: 'open-negotiation', cloneId: free.id, wageK, years: 2 }, 'invalid-amount')
  for (const years of [0, 6, -1, 2.5, Number.NaN, Infinity, '3', null, undefined]) refused(s, { type: 'open-negotiation', cloneId: free.id, wageK: 50, years }, 'invalid-length')
  assert.ok(applyCommand(s, { type: 'open-negotiation', cloneId: other.id, feeK: Math.ceil(0.6 * other.marketValueK) }).ok)
  applyCommand(s, { type: 'advance-window-day' })
  const n = s.world.market!.negotiations[0]
  if (n.status === 'open' && n.stage === 'fee') {
    for (const feeK of [-1, 0, Number.NaN, 1.5, 1000001, '100']) refused(s, { type: 'counter', negotiationId: n.id, feeK }, 'invalid-amount')
  }
})

test('T3: an unknown or closed negotiation or a counter out of turn is rejected and the world is unchanged', () => {
  const { s, other } = inWindow()
  for (const negotiationId of [1, 99, -1, 1.5, '1', null, undefined, { negotiationId: 1 }]) {
    for (const type of ['counter', 'accept', 'walk-away']) refused(s, { type, negotiationId, feeK: 100 }, 'unknown-negotiation')
  }
  assert.ok(applyCommand(s, { type: 'open-negotiation', cloneId: other.id, feeK: Math.ceil(0.6 * other.marketValueK) }).ok)
  // WM-99: a walk-away on the other side's turn withdraws the offer (WDR-001); a counter or an accept stays out of turn
  for (const type of ['counter', 'accept']) refused(s, { type, negotiationId: 1, feeK: 100 }, 'not-your-turn')
  applyCommand(s, { type: 'advance-window-day' })
  if (s.world.market!.negotiations[0].status === 'open') assert.ok(applyCommand(s, { type: 'walk-away', negotiationId: 1 }).ok)
  for (const type of ['counter', 'accept', 'walk-away']) refused(s, { type, negotiationId: 1, feeK: 100 }, 'negotiation-closed')
})

test('T3: an offer for an own clone or a clone in talks is rejected and the world is unchanged', () => {
  const { s, other, free, own } = inWindow()
  // an own clone takes a renewal at any time, a wage and a length whose last season is later than his contract's; or
  // the same, so with his contract set to end three seasons on, 2 seasons end too early
  refused(s, { type: 'open-negotiation', cloneId: own.id, feeK: 100 }, 'invalid-amount')
  const until = own.contract!.untilSeason
  own.contract!.untilSeason = s.world.season + 3
  refused(s, { type: 'open-negotiation', cloneId: own.id, wageK: 50, years: 2 }, 'invalid-length')
  own.contract!.untilSeason = until
  own.contract!.renewalWageK = 50   // a renewal agreed
  refused(s, { type: 'open-negotiation', cloneId: own.id, wageK: 50, years: 5 }, 'own-clone')
  delete own.contract!.renewalWageK
  for (const cloneId of [999999, -1, 1.5, '1', null, undefined]) refused(s, { type: 'open-negotiation', cloneId, feeK: 100 }, 'unknown-clone')
  assert.ok(applyCommand(s, { type: 'open-negotiation', cloneId: other.id, feeK: Math.ceil(0.6 * other.marketValueK) }).ok)
  assert.ok(applyCommand(s, { type: 'open-negotiation', cloneId: free.id, wageK: 50, years: 2 }).ok)
  refused(s, { type: 'open-negotiation', cloneId: other.id, feeK: other.marketValueK }, 'clone-in-talks')
  refused(s, { type: 'open-negotiation', cloneId: free.id, wageK: 60, years: 3 }, 'clone-in-talks')
  // A renewal in talks: the clone cannot be released until the user walks away (the order of a release and a negotiation).
  const mine = Object.values(s.world.clones).find((c) => c.clubId === s.world.userClubId && c.id !== own.id && c.role === own.role && s.world.season - c.birthSeason >= WM39.eligibleAge)!
  mine.contract!.untilSeason = s.world.season
  assert.ok(applyCommand(s, { type: 'open-negotiation', cloneId: mine.id, wageK: mine.contract!.wageK, years: 2 }).ok)
  refused(s, { type: 'release-clone', cloneId: mine.id }, 'release-not-allowed')
  refused(s, { type: 'open-negotiation', cloneId: mine.id, wageK: 60, years: 3 }, 'clone-in-talks')
})

// An AI club bids for the user's last calm goalkeeper, made the cheapest in the world and put on the user's transfer list, as
// window day 1 ends (WM-109, GQ-9): the negotiation waits for the user as seller.
function aiBidForUser(): { s: Session; bid: number } {
  const s = career()
  applyCommand(s, { type: 'auto-complete-draft' })
  const w = s.world, user = w.userClubId!
  const eligible = (c: { birthSeason: number }) => w.season - c.birthSeason >= WM39.eligibleAge
  const k = pack.league.clubIds.find((x) => x !== user)!
  for (const c of Object.values(w.clones).filter((c) => c.clubId === k && c.role === 'P' && eligible(c)).slice(-2)) Object.assign(c, { clubId: null, contract: null, shirt: null })
  clubsChanged(w)   // clones moved by hand
  for (const c of Object.values(w.clones)) if (c.clubId === null && c.role === 'P' && eligible(c)) delete w.clones[c.id]
  s.derived = buildDerived(w)
  const g = Object.values(w.clones).filter((c) => c.clubId === user && c.role === 'P' && eligible(c) && ambitionZ(c) <= 0.5).at(-1)!
  const rest = Object.values(w.clones).filter((c) => c.clubId !== null && c.role === 'P' && c.id !== g.id).map((c) => c.marketValueK)
  g.marketValueK = Math.min(Math.floor(fundamentalValue(w, s.derived, g.id) / 2), Math.min(...rest) - 1)
  g.listed = true
  assert.ok(applyCommand(s, { type: 'advance-window-day' }).ok)
  const n = w.market!.negotiations.find((x) => x.cloneId === g.id && x.buyerId !== user && x.status === 'open')!
  assert.ok(n && n.turn === 'seller', 'the AI bid waits for the user')
  return { s, bid: n.id }
}

test('T3: the user\'s commands as seller with bad amounts, out of turn or on a closed bid are rejected and the world is unchanged', () => {
  const { s, bid } = aiBidForUser()
  for (const feeK of [-1, 0, Number.NaN, 1.5, 1000001, Infinity, '100', null, undefined, { feeK: 5 }]) refused(s, { type: 'counter', negotiationId: bid, feeK }, 'invalid-amount')
  refused(s, { type: 'counter', negotiationId: bid + 1000, feeK: 100 }, 'unknown-negotiation')
  refused(s, { type: 'advance-window-day' }, 'pending-decisions')
  assert.ok(applyCommand(s, { type: 'counter', negotiationId: bid, feeK: 1000000 }).ok)
  // WM-99: a walk-away on the buyer's turn withdraws the counter (WDR-001); a counter or an accept stays out of turn
  for (const type of ['counter', 'accept']) refused(s, { type, negotiationId: bid, feeK: 100 }, 'not-your-turn')
  declineBids(s)   // the other clubs' bids for his surplus clones, not the one countered
  assert.ok(applyCommand(s, { type: 'advance-window-day' }).ok)
  const n = s.world.market!.negotiations.find((x) => x.id === bid)!
  if (n.status === 'open') assert.ok(applyCommand(s, { type: 'walk-away', negotiationId: bid }).ok)
  for (const type of ['counter', 'accept', 'walk-away']) refused(s, { type, negotiationId: bid, feeK: 100 }, 'negotiation-closed')
})

/** Fails on a key of a negotiation's hidden part at any depth (§10: R, rw, the AI limit and need never cross). */
function noHidden(value: unknown, where: string): void {
  const forbidden = new Set(['hidden', 'reservationK', 'reservationWageK', 'limitK', 'need'])
  const walk = (v: unknown, path: string): void => {
    if (v === null || typeof v !== 'object') return
    for (const [key, x] of Object.entries(v)) {
      assert.ok(!forbidden.has(key), `${where}: ${path}.${key}`)
      walk(x, `${path}.${key}`)
    }
  }
  walk(value, '')
}

test('T3: no event, decision or rejection of a window with AI bids, renewals and the user\'s talks carries the hidden part of a negotiation', () => {
  const { s, bid } = aiBidForUser()
  const w = s.world, user = w.userClubId!
  const check = (r: ReturnType<typeof applyCommand>, what: string) => {
    noHidden(r.ok ? r.events : r.rejection, what)
    noHidden(pendingDecisions(s), `${what}: decisions`)
  }
  check(applyCommand(s, { type: 'counter', negotiationId: bid, feeK: 0 }), 'a bad counter')
  check(applyCommand(s, { type: 'advance-window-day' }), 'an advance waiting')
  check(applyCommand(s, { type: 'accept', negotiationId: bid }), 'accept as seller')
  const eligible = (c: { birthSeason: number }) => w.season - c.birthSeason >= WM39.eligibleAge
  const other = Object.values(w.clones).find((c) => c.clubId !== null && c.clubId !== user && eligible(c) && c.marketValueK >= 100 && c.marketValueK < 5000 && !w.market!.negotiations.some((n) => n.cloneId === c.id))!
  const free = Object.values(w.clones).find((c) => c.clubId === null && eligible(c) && !w.market!.negotiations.some((n) => n.cloneId === c.id))!
  check(applyCommand(s, { type: 'open-negotiation', cloneId: other.id, feeK: Math.ceil(0.6 * other.marketValueK) }), 'a purchase')
  check(applyCommand(s, { type: 'open-negotiation', cloneId: free.id, wageK: 10, years: 2 }), 'a signing')
  for (let day = 0; day < 6 && w.phase.kind === 'summer-window'; day++) {
    for (const d of pendingDecisions(s)) {
      if (d.kind !== 'negotiation-reply') continue
      const n = w.market!.negotiations.find((x) => x.id === d.negotiationId)!
      check(applyCommand(s, n.stage === 'fee' ? { type: 'counter', negotiationId: n.id, feeK: Math.ceil(0.9 * other.marketValueK) } : { type: 'walk-away', negotiationId: n.id }), 'an answer')
    }
    check(applyCommand(s, { type: 'advance-window-day' }), `day ${day + 2}`)
  }
  assert.ok(w.market!.negotiations.some((n) => n.kind === 'renewal' && n.buyerId !== user), 'AI renewals ran')
})

test('T3: malformed queries are rejected with their code and the world is unchanged', () => {
  const s = career()
  applyCommand(s, { type: 'auto-complete-draft' })
  const user = s.world.userClubId!
  const cases: [unknown, string][] = [
    [null, 'unknown-query'], ['squad', 'unknown-query'], [{ type: 'gazette' }, 'unknown-query'], [{ type: '__proto__' }, 'unknown-query'],
    [{ type: 'squad', clubId: '101' }, 'unknown-club'], [{ type: 'squad', clubId: 99999 }, 'unknown-club'],
    [{ type: 'squad', clubId: user, sort: { key: 'strength', dir: 'asc' } }, 'invalid-sort'], [{ type: 'squad', clubId: user, sort: { key: 'rating', dir: 'desc' } }, 'invalid-sort'],
    [{ type: 'squad', clubId: user, filter: { role: 'GK' } }, 'invalid-filter'], [{ type: 'clone', cloneId: 1.5 }, 'unknown-clone'], [{ type: 'clone' }, 'unknown-clone'],
    [{ type: 'lineup', lineup: { formation: '6-3-1', starters: [] } }, 'invalid-lineup'], [{ type: 'lineup', lineup: { formation: '4-4-2', starters: [1.5] } }, 'invalid-lineup'],
    [{ type: 'lineup', lineup: { formation: '4-4-2', starters: [], world: {} } }, 'invalid-lineup'],
    [{ type: 'slot-candidates', slotIndex: -1 }, 'invalid-slot'], [{ type: 'slot-candidates', slotIndex: 0, formation: '6-3-1' }, 'invalid-slot'],
    [{ type: 'standings', division: 1 }, 'unknown-division'], [{ type: 'fixtures', matchday: 39 }, 'unknown-matchday'], [{ type: 'matchday-result' }, 'unknown-matchday'],
    // cup-day-result refuses a date outside 1–39 or of another type
    [{ type: 'cup-day-result', date: 0 }, 'unknown-matchday'], [{ type: 'cup-day-result', date: 40 }, 'unknown-matchday'],
    [{ type: 'cup-day-result', date: 1.5 }, 'unknown-matchday'], [{ type: 'cup-day-result', date: '3' }, 'unknown-matchday'], [{ type: 'cup-day-result' }, 'unknown-matchday'],
    [{ type: 'market' }, 'invalid-filter'], [{ type: 'market', filter: { maxValueK: -1 } }, 'invalid-filter'], [{ type: 'market', filter: { clubId: 99999 } }, 'invalid-filter'],
    [{ type: 'transfers', season: 'all' }, 'invalid-filter'], [{ type: 'finances', clubId: 99999 }, 'unknown-club'], [{ type: 'cup', cup: { kind: 'league', league: 0 } }, 'unknown-cup'],
    [{ type: 'draft' }, 'wrong-phase'], [{ type: 'draft-picks' }, 'wrong-phase'], [{ type: 'youth-draft' }, 'wrong-phase'], [{ type: 'season-summary' }, 'wrong-phase'],
    // match-result refuses an unplayed or unknown fixture, an unknown division or cup and wrong argument types
    [{ type: 'match-result', division: 0, index: 0 }, 'not-played'], [{ type: 'match-result', division: 0, index: '0' }, 'not-played'],
    [{ type: 'match-result', division: 0 }, 'not-played'], [{ type: 'match-result', division: 99, index: 0 }, 'unknown-division'],
    [{ type: 'match-result', division: '0', index: 0 }, 'unknown-division'], [{ type: 'match-result', index: 0 }, 'unknown-division'],
    [{ type: 'match-result', cup: { kind: 'league', league: 0 }, date: 2, homeId: 1, awayId: 2 }, 'unknown-cup'],
    [{ type: 'match-result', cup: null, date: 2, homeId: 1, awayId: 2 }, 'unknown-cup'],
    [{ type: 'match-result', cup: { kind: 'continental', cup: 0 }, date: '2', homeId: 1, awayId: 2 }, 'unknown-cup'],
    [{ type: 'match-result', cup: { kind: 'continental', cup: 0 }, date: 2, homeId: '1', awayId: 2 }, 'unknown-cup'],
    [{ type: 'match-result', cup: { kind: 'continental', cup: 0 }, date: 2, homeId: 1, awayId: 1.5 }, 'unknown-cup'],
    [{ type: 'match-result', cup: { kind: 'continental', cup: 0 }, date: 2, homeId: 1 }, 'unknown-cup'],
  ]
  for (const [q, code] of cases) {
    const before = [worldHash(s.world), s.journal.length, s.version]
    assert.deepEqual(runQuery(s, q as Query), { kind: 'query-rejected', code }, JSON.stringify(q))
    assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before)
  }
})

test('T3: malformed followed-match commands are rejected and the open match and world are unchanged', () => {
  const { s } = inMatchday()
  while (s.world.phase.kind !== 'matchday') { declineBids(s); applyCommand(s, { type: 'advance-window-day' }) }
  assert.ok(applyCommand(s, { type: 'open-match' }).ok)
  const minute = s.match!.f.m.minute
  for (const toMinute of [-1, 1.5, '45', null, Number.NaN, 2 ** 53]) refused(s, { type: 'advance-match', toMinute }, 'invalid-command')
  for (const [outId, inId] of [['4', 15], [4, '15'], [null, 15], [4, undefined]]) refused(s, { type: 'substitute', outId, inId }, 'invalid-command')
  refused(s, { type: 'set-tactics', tactics: { tempo: 9 } }, 'not-in-a-stop')
  assert.equal(s.match!.f.m.minute, minute)
})
