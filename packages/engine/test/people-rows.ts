// Executes specs/people.tsv against packages/engine: every club's manager, a manager's card, a referee's card and the referee
// of the user's next match and of each result. One career of the 20-club fixture on the synthetic pack with six referee profiles added
// (as specs/adapters/referees.ts builds it), played by the harness into season 2, so a manager has a finished season at his club.
// Every expected value is read here from the world by the rule, never from the view under test.
import assert from 'node:assert/strict'

import { answer, apply as applyHarness } from '../harness/metrics.ts'
import {
  ALMANAC_ROWS, applyCommand, buildDerived, buildPackIndex, coachFormations, coachRetireProbability, createCareer, fixtureList, nextStep, runQuery, standings, startReputation, worldHash,
  type CloneName, type CoachClone, type Command, type MatchResult, type PackIndex, type Query, type RuntimePack, type Session, type UserManager, type World,
} from '../src/index.ts'
import { coachValue, toStars } from '@football-reborn/contract'
import { refereeOf } from '../src/clone.ts'
import {
  assertViewShape, byName, coachNameView, nameView, type CloneNameView, type CoachAlmanacView, type ManagerCardView, type ManagersView, type RefereeCardView,
} from '../src/views.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

// the row's own seed ppl-001; the board keeps the user (boardKeepsUser), so the sacking that moved it to ppl-001-1 no longer ends the walk
const SEED = 'ppl-001'

function refereePack(): PackIndex {
  const base = syntheticRuntimePack()
  const first = Math.max(...base.people.map((p) => p.id)) + 1
  const added = Array.from({ length: 6 }, (_, k) => ({
    id: first + k, knownAs: `Referee ${k}`, dnaCode: `RF${String.fromCharCode(65 + k)}`, firstName: 'Ref', lastName: `Eree${k}`, nationality: k % 2 ? 'ITA' : 'BRA', birthYear: 1950,
  }))
  const pack: RuntimePack = { ...base, people: [...base.people, ...added], referees: added.map((p, i) => ({ id: 100 + i, person: p.id })) }
  return buildPackIndex(pack, 'synthetic-people')
}
function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected`)
}
/** Plays on, the user's choices taken by the harness, until `done` holds. */
function playUntil(s: Session, done: (w: World) => boolean): void {
  s.harness = { userAi: true }
  while (!done(s.world)) {
    // the season's end reached: the summary goes on to the youth draft, which the AI picks, and the next season opens
    if (s.world.phase.kind === 'season-end') {
      if (s.world.phase.stage.name === 'summary') ok(s, { type: 'continue' })
      else ok(s, { type: 'auto-draft-youth' })
      continue
    }
    const step = nextStep(s, 'season-end')
    applyHarness(s, 'stop' in step ? answer(s) : step)
  }
  delete s.harness
}
const at = (season: number, next: number) => (w: World) => w.season === season && w.phase.kind === 'matchday' && w.phase.next === next
/** A query's view, read twice: the same both times, its shape valid, the career untouched. */
function read<V>(s: Session, q: Query): V {
  const before = worldHash(s.world), version = s.version
  const a = runQuery(s, q), b = runQuery(s, q)
  assert.deepEqual(a, b, `${q.type} reads the same twice`)
  assert.equal(worldHash(s.world), before, `${q.type} leaves the world`)
  assert.equal(s.version, version)
  if (a.kind !== 'query-rejected') assertViewShape(a)
  return a as V
}
const results = (w: World): MatchResult[] => w.seasonState.divisions.flatMap((d) => d.results.filter((r): r is MatchResult => r !== null))
const same = (a: CloneName | undefined, b: CloneName) => !!a && a.dnaCode === b.dnaCode && a.generation === b.generation

let fx: { pack: PackIndex; s: Session; md5: World; summary: World } | null = null
/** The career at season 1's matchday 5 (kept as `md5`), at season 1's summary (kept as `summary`), then at season 2's matchday 4. */
function fixture() {
  if (!fx) {
    const pack = refereePack()
    const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) })
    assert.ok(!('error' in s))
    ok(s, { type: 'auto-complete-draft' })
    playUntil(s, at(1, 5))
    const md5 = structuredClone(s.world)
    playUntil(s, (w) => w.season === 1 && w.phase.kind === 'season-end' && w.phase.stage.name === 'summary')
    const summary = structuredClone(s.world)
    playUntil(s, at(2, 4))
    fx = { pack, s, md5, summary }
  }
  return fx
}
const onWorld = (fx: { pack: PackIndex; s: Session }, world: World): Session => ({ ...fx.s, world, derived: buildDerived(world), journal: [] })

/** PPL-001: every club's manager, the user's at his club, in club id order; no club with an empty bench. */
export function ppl001(): void {
  const f = fixture()
  for (const s of [onWorld(f, f.md5), f.s]) {
    const w = s.world, v = read<ManagersView>(s, { type: 'managers' })
    const want = Object.keys(w.clubs).map(Number).sort((a, b) => a - b).flatMap((k) => {
      if (k === w.userClubId) {
        const um = w.userManager!
        return [{ clubId: k, name: coachNameView(f.pack, um.name, um.dnaId), age: w.season - um.birthSeason, user: true }]
      }
      const c = Object.values(w.coaches ?? {}).find((x) => x.clubId === k)
      return c ? [{ clubId: k, name: coachNameView(f.pack, c.name, c.dnaId), age: w.season - c.birthSeason, user: false }] : []
    })
    assert.deepEqual(v.managers, want)
    for (const m of v.managers) assert.equal(m.name.dnaPrimeYear, null, 'a manager\'s name carries no prime year')
    assert.ok(want.filter((m) => !m.user).length >= 10, 'the fixture seats AI managers')
    assert.equal(want.filter((m) => m.user).length, 1)
  }
  // the pick of the next manager waiting: the user's club has none to name
  const w = structuredClone(f.s.world)
  w.retiredManager = w.userManager!; w.userManager = null
  const v = read<ManagersView>(onWorld(f, w), { type: 'managers' })
  assert.equal(v.managers.some((m) => m.clubId === w.userClubId), false)
}

/** PPL-002: a manager's card, an AI club's and the user's: name, age, nation, formations, values, seasons, record and trophies. */
export function ppl002(): void {
  const f = fixture(), s = f.s, w = s.world, pack = f.pack
  const stars = (z: number, st: number) => toStars(coachValue(z, st))
  // WM-300: six sliders, mentality last; a runtime style of five levels (an older version's) or none reads mentality 3.
  const styleOf = (st: readonly number[] | undefined) =>
    st && (st.length === 6 || st.length === 5)
      ? { tempo: st[0], width: st[1], pressing: st[2], lineHeight: st[3], passingStyle: st[4], mentality: st.length === 6 ? st[5] : 3 }
      : { tempo: 3, width: 3, pressing: 3, lineHeight: 3, passingStyle: 3, mentality: 3 }
  let ai = 0
  for (const k of Object.keys(w.clubs).map(Number)) {
    const v = read<ManagerCardView | { kind: 'query-rejected'; reason: string }>(s, { type: 'manager-card', clubId: k as never })
    const user = k === w.userClubId
    const c = user ? null : Object.values(w.coaches ?? {}).find((x) => x.clubId === k)
    if (!user && !c) { assert.deepEqual(v, { kind: 'query-rejected', code: 'no-manager' }); continue }
    assert.equal(v.kind, 'manager-card')
    const card = v as ManagerCardView
    const held = user ? w.userManager! : c!
    const coach = pack.coachByPerson.get(held.dnaId)!
    const row = standings(w).find((r) => r.clubId === k)!
    const here = new Set(held.seasons.filter((r) => r.clubId === k).map((r) => r.season))
    const age = w.season - held.birthSeason
    assert.deepEqual(card, {
      kind: 'manager-card', clubId: k, user, name: coachNameView(pack, held.name, held.dnaId), age,
      retireChance: user && age >= 56 ? coachRetireProbability(age + 1) : null,   // PPL-005
      reputation: toStars(held.reputation ?? startReputation(pack, held.dnaId)),   // WM-284
      nationality: pack.personById.get(held.dnaId)!.nationality, formations: user ? w.userManager!.formations : coachFormations(w, pack, c!.id),
      values: {
        developing: stars(user ? w.userManager!.develop : coach.develop, coach.stars), motivating: stars(user ? w.userManager!.motivate : coach.motivate, coach.stars),
        discipline: coach.discipline === undefined ? stars(0, coach.stars) : toStars(coach.discipline),
        reading: coach.reading === undefined ? stars(0, coach.stars) : toStars(coach.reading),
        style: styleOf(coach.style),
      },
      seasons: here.size + 1, record: { played: row.played, won: row.won, drawn: row.drawn, lost: row.lost },
      trophies: held.trophies.filter((t) => here.has(t.season)),
    }, `club ${k}`)
    assert.equal(card.record.played, 3, 'season 2 at matchday 4 has played three league matches')
    if (here.size) assert.equal(card.seasons, 2, 'a manager at his club through season 1 is in his second season there')
    if (!user) ai++
  }
  assert.ok(ai >= 10)
  // the season-1 winner's manager, if he stayed, carries the title among his trophies at the club
  const champion = w.history.seasons[0].table[0].clubId
  const ch = read<ManagerCardView | { kind: 'query-rejected' }>(s, { type: 'manager-card', clubId: champion as never })
  if (ch.kind === 'manager-card' && ch.seasons === 2) assert.deepEqual(ch.trophies.filter((t) => t.season === 1).map((t) => t.competition).includes(0), true)
  assert.deepEqual(runQuery(s, { type: 'manager-card', clubId: 999_999 as never }), { kind: 'query-rejected', code: 'unknown-club' })
}

/** PPL-003: a referee's card: his name and nation and every played match of the season whose result stores him, with its cards and penalties. */
export function ppl003(): void {
  const f = fixture()
  for (const s of [onWorld(f, f.md5), f.s]) {
    const w = s.world, all = results(w)
    let counted = 0
    for (const ref of w.referees!) {
      const v = read<RefereeCardView>(s, { type: 'referee-card', code: ref.name.dnaCode })
      const fx = fixtureList(w)
      const want = fx.filter((x) => same(w.seasonState.divisions[0].results[x.index]?.referee, ref.name))
        .sort((a, b) => a.matchday - b.matchday || a.index - b.index)
        .map((x) => {
          const r = w.seasonState.divisions[0].results[x.index]!
          return {
            competition: 0, day: null, matchday: x.matchday, homeId: x.homeId, awayId: x.awayId, homeGoals: r.homeGoals, awayGoals: r.awayGoals,
            yellow: r.cards.filter((c) => c.kind === 'yellow').length, red: r.cards.filter((c) => c.kind === 'red' || c.kind === 'second-yellow').length,
            penalties: r.scorers.filter((g) => g.penalty === true).length,
          }
        })
      assert.deepEqual(v, { kind: 'referee-card', code: ref.name.dnaCode, name: nameView(f.pack, ref.name, null), nationality: f.pack.personById.get(ref.dnaId)!.nationality, matches: want })
      counted += v.matches.length
    }
    assert.equal(counted, all.length, 'each played match is on one referee card')
  }
  assert.deepEqual(runQuery(f.s, { type: 'referee-card', code: 'ZZZ' }), { kind: 'query-rejected', code: 'unknown-referee' })
}

/** PPL-004: the referee of the user's next match before it is played, and of each result after: WM-236's referee, the one the result stores. */
export function ppl004(): void {
  const f = fixture(), s = onWorld(f, structuredClone(f.md5)), w = s.world
  const career = read<{ nextFixture: { matchday: number; referee: unknown } }>(s, { type: 'career' })
  const next = fixtureList(w).find((x) => x.matchday === 5 && (x.homeId === w.userClubId || x.awayId === w.userClubId))!
  assert.deepEqual(career.nextFixture.referee, nameView(f.pack, refereeOf(w, w.season, 0, next.index)!, null))
  playUntil(s, at(1, 6))
  const stored = s.world.seasonState.divisions[0].results[next.index]!.referee!
  assert.deepEqual(career.nextFixture.referee, nameView(f.pack, stored, null), 'the match takes the referee the pre-match named')
  const result = read<{ fixtures: { competition: number; fixture: number; referee: unknown }[] }>(s, { type: 'matchday-result', matchday: 5 })
  assert.equal(result.fixtures.length, 10)
  for (const x of result.fixtures) assert.deepEqual(x.referee, nameView(f.pack, s.world.seasonState.divisions[0].results[x.fixture]!.referee!, null))
}

/**
 * PPL-005: the user's manager's card carries, from 56, the chance he retires at the season's end, WM-223's table at his age
 * after ageing as Home's Manager row reads it (UMG-017); below 56, and on every AI manager's card whatever his age, none.
 */
export function ppl005(): void {
  const f = fixture()
  const w = structuredClone(f.s.world), s = onWorld(f, w), user = w.userClubId!
  const card = (k: number) => read<ManagerCardView>(s, { type: 'manager-card', clubId: k as never })
  for (const age of [35, 55, 56, 57, 70]) {
    w.userManager!.birthSeason = w.season - age
    const c = card(user)
    assert.equal(c.age, age)
    const home = (runQuery(s, { type: 'career' }) as { manager: { retireChance: number | null } }).manager.retireChance
    if (age < 56) assert.equal(c.retireChance, null, `at ${age}`)
    else assert.ok(Math.abs(c.retireChance! - coachRetireProbability(age + 1)) < 1e-12, `at ${age}: ${c.retireChance}`)
    assert.equal(c.retireChance, home, `at ${age}: the card and Home's row read the same chance`)
  }
  assert.ok(Math.abs(coachRetireProbability(57) - 0.031) < 1e-12 && Math.abs(coachRetireProbability(71) - 0.171) < 1e-12)
  let ai = 0
  for (const c of Object.values(w.coaches ?? {})) {
    if (c.clubId === null) continue
    c.birthSeason = w.season - 70
    assert.equal(card(c.clubId).retireChance, null, `club ${c.clubId}: an AI manager's card carries no chance`)
    ai++
  }
  assert.ok(ai >= 10)
}

/** PPL-006's expected values, read from the world: a manager at work, his row in the list and his record. */
type Held = (UserManager | CoachClone) & { user: boolean }
type WorkingRow = { clubId: number; name: CloneNameView; user: boolean; seasons: number; clubs: number; trophies: number }

/** The manager of a club: the user's manager at his club, or the coach clone on its bench. */
const heldAt = (w: World, clubId: number): Held | null => {
  if (clubId === w.userClubId) return w.userManager ? { ...w.userManager, user: true } : null
  const c = Object.values(w.coaches ?? {}).find((x) => x.clubId === clubId)
  return c ? { ...c, user: false } : null
}
/** His stored season rows, with the season in play last at his club unless a stored row already holds it (the summary). */
type ExpectedSeason = { season: number; clubId: number | null; place?: number; division?: number }
const seasonsOf = (w: World, held: Held, clubId: number): ExpectedSeason[] => {
  const rows: ExpectedSeason[] = held.seasons.map((r) => ({ season: r.season, clubId: r.clubId, ...(r.place === undefined ? {} : { place: r.place }), ...(r.division === undefined ? {} : { division: r.division }) }))
  return rows.some((r) => r.season === w.season) ? rows : [...rows, { season: w.season, clubId }]
}
/** His clubs in the order he joined them, with the seasons at each; a season without a club keeps its null entry. */
const clubsOf = (rows: readonly { clubId: number | null }[]): { clubId: number | null; seasons: number }[] => {
  const clubs: { clubId: number | null; seasons: number }[] = []
  for (const row of rows) {
    const held = clubs.find((c) => c.clubId === row.clubId)
    if (held) held.seasons++
    else clubs.push({ clubId: row.clubId, seasons: 1 })
  }
  return clubs
}
/** The user's manager at his club when the world has both, and every coach clone on a bench: user first, most trophies, most seasons, by name, lower club id. */
const workingOf = (w: World, pack: PackIndex): WorkingRow[] => {
  const held: { clubId: number; m: Held }[] = []
  if (w.userClubId !== null && w.userManager) held.push({ clubId: w.userClubId, m: { ...w.userManager, user: true } })
  for (const c of Object.values(w.coaches ?? {})) if (c.clubId !== null && c.clubId !== w.userClubId) held.push({ clubId: c.clubId, m: { ...c, user: false } })
  const rows = held.map(({ clubId, m }) => {
    const seasons = seasonsOf(w, m, clubId)
    return {
      name: m.name,
      row: {
        clubId, name: coachNameView(pack, m.name, m.dnaId), user: m.user, seasons: seasons.length,
        clubs: new Set(seasons.flatMap((r) => (r.clubId === null ? [] : [r.clubId]))).size, trophies: m.trophies.length,
      },
    }
  })
  rows.sort((a, b) => Number(b.row.user) - Number(a.row.user) || b.row.trophies - a.row.trophies || b.row.seasons - a.row.seasons
    || byName(a.name, b.name) || a.row.clubId - b.row.clubId)
  return rows.map((x) => x.row)
}
const recordOf = (w: World, pack: PackIndex, clubId: number, held: Held) => {
  const seasons = seasonsOf(w, held, clubId)
  return {
    kind: 'manager-record' as const, clubId, name: coachNameView(pack, held.name, held.dnaId), user: held.user, birthSeason: held.birthSeason,
    clubs: clubsOf(seasons),
    seasons: seasons.map((r) => ({
      season: r.season, clubId: r.clubId, place: r.place ?? null, division: r.division ?? null,
      trophies: held.trophies.filter((t) => t.season === r.season).map((t) => t.competition),
    })),
    trophies: held.trophies.map((t) => ({ season: t.season, competition: t.competition })),
  }
}
const recordQuery = (clubId: number): Query => ({ type: 'manager-record', clubId: clubId as never })

/** PPL-006: the managers at work and the retired coaches in the Almanac, each club's manager record and card seasons, and the user without a club. */
export function ppl006(): void {
  const f = fixture(), pack = f.pack
  const worlds: [string, Session][] = [
    ['season 1 matchday 5', onWorld(f, f.md5)],
    ['season 1 summary', onWorld(f, f.summary)],
    ['season 2 matchday 4', f.s],
  ]
  for (const [label, s] of worlds) {
    const w = s.world, allWorking = workingOf(w, pack), wantWorking = allWorking.slice(0, ALMANAC_ROWS)
    const list = read<CoachAlmanacView>(s, { type: 'coach-almanac', text: '' })
    assert.equal(list.kind, 'coach-almanac')
    assert.deepEqual(list.working, wantWorking, `${label}: working rows in the order of the user, trophies, seasons, name and club id`)
    assert.ok(list.working.length <= ALMANAC_ROWS, `${label}: at most 50 working rows`)
    assert.equal(list.working[0].user, true, `${label}: the user's manager is first`)
    assert.equal(list.total, allWorking.length + w.history.retiredCoaches.length, `${label}: total counts the managers at work and the retired coaches`)
    // the code and generation of the user's manager in lower case find him; "zzzz" finds nobody
    const um = w.userManager!
    const code = `${um.name.dnaCode.toLowerCase()}-${um.name.generation}`
    const found = read<CoachAlmanacView>(s, { type: 'coach-almanac', text: code })
    const wantUser = wantWorking.find((r) => r.user)!
    assert.deepEqual(found.working, [wantUser], `${label}: the code finds the user's manager`)
    assert.equal(found.total, 1, `${label}: total counts the manager at work the code finds`)
    assert.deepEqual(found.rows, [], `${label}: no retired coach matches the code`)
    const none = read<CoachAlmanacView>(s, { type: 'coach-almanac', text: 'zzzz' })
    assert.equal(none.total, 0, `${label}: zzzz finds nobody`)
    assert.deepEqual(none.working, [], `${label}: zzzz finds no manager at work`)
    assert.deepEqual(none.rows, [], `${label}: zzzz finds no retired coach`)
    // each club's record, and its card counting the same seasons there, at the summary too; the world hashed once around them all
    const before = worldHash(w)
    const peek = <V>(q: Query): V => {
      const v = runQuery(s, q)
      if (v.kind !== 'query-rejected') assertViewShape(v)
      return v as V
    }
    for (const k of Object.keys(w.clubs).map(Number).sort((a, b) => a - b)) {
      const held = heldAt(w, k)
      const got = peek<ReturnType<typeof recordOf> | { kind: 'query-rejected'; code: string }>(recordQuery(k))
      if (!held) {
        assert.deepEqual(got, { kind: 'query-rejected', code: 'no-manager' }, `${label}: club ${k} has an empty bench`)
        continue
      }
      const want = recordOf(w, pack, k, held)
      assert.deepEqual(got, want, `${label}: club ${k} record`)
      const card = peek<ManagerCardView>({ type: 'manager-card', clubId: k as never })
      assert.equal(card.seasons, want.seasons.filter((r) => r.clubId === k).length, `${label}: club ${k} card counts the record's seasons there`)
    }
    assert.equal(worldHash(w), before, `${label}: the records and the cards leave the world`)
    assert.deepEqual(runQuery(s, recordQuery(999_999)), { kind: 'query-rejected', code: 'unknown-club' }, `${label}: unknown club`)
  }
  // a club with an empty bench is refused with no-manager
  const emptyWorld = structuredClone(f.s.world)
  const emptyClub = Object.keys(emptyWorld.clubs).map(Number).sort((a, b) => a - b)
    .find((k) => k !== emptyWorld.userClubId && !Object.values(emptyWorld.coaches ?? {}).some((c) => c.clubId === k))
    ?? (() => {
      const c = Object.values(emptyWorld.coaches ?? {}).find((x) => x.clubId !== null)!
      const k = c.clubId!
      c.clubId = null
      return k
    })()
  assert.deepEqual(runQuery(onWorld(f, emptyWorld), recordQuery(emptyClub)), { kind: 'query-rejected', code: 'no-manager' }, 'a club with an empty bench has no manager')
  // without a club the user's manager is at work at no club and in no retired row
  const noClub = structuredClone(f.s.world)
  const oldUserClub = noClub.userClubId!, um = noClub.userManager!
  noClub.userClubId = null
  const ns = onWorld(f, noClub), nw = ns.world, nWorking = workingOf(nw, pack)
  const nList = read<CoachAlmanacView>(ns, { type: 'coach-almanac', text: '' })
  assert.deepEqual(nList.working, nWorking.slice(0, ALMANAC_ROWS), 'without a club: working rows')
  assert.equal(nList.working.some((r) => r.user), false, 'without a club: no working row is the user\'s')
  assert.equal(nList.total, nWorking.length + nw.history.retiredCoaches.length, 'without a club: total counts the managers at work and the retired coaches')
  const umCode = um.name.dnaCode, umGeneration = um.name.generation
  assert.equal(nList.working.some((r) => r.name.dnaCode === umCode && r.name.generation === umGeneration), false, 'without a club: the user\'s manager is not at work')
  assert.equal(nList.rows.some((r) => r.name.dnaCode === umCode && r.name.generation === umGeneration), false, 'without a club: the user\'s manager is not retired')
  assert.deepEqual(runQuery(ns, recordQuery(oldUserClub)), { kind: 'query-rejected', code: 'no-manager' }, 'without a club: his old club has no manager')
}

export const peopleRows = { 'PPL-001': ppl001, 'PPL-002': ppl002, 'PPL-003': ppl003, 'PPL-004': ppl004, 'PPL-005': ppl005, 'PPL-006': ppl006 } as const

