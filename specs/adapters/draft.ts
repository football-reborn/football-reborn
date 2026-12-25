// Executes specs/draft.tsv against packages/engine (season-1 world: the four-league draw, each club's ex-players, pool, every
// club's 18, the draft by role, academy seed, and New Career's createCareer and redraw-squad on the four-league world).
// Seeds and packs come from each row's `when`; counts and shares from constants.ts. Expected picks,
// club orders and scores are recomputed here from the rules, not read back from the engine.
import { clubsChanged } from '../../packages/engine/src/club-index.ts'   // a fixture that moves clones by hand drops the club index
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { ALMANAC_CLUBS_FILE, type AlmanacClubs, type RuntimePack } from '../../packages/contract/src/index.ts'
import {
  ATTR_INDEX, CATEGORY_SLICE, LEAGUE_SIZE, VISIBLE_CATEGORIES, WM10, WM12, WM13, WM15, WM16, WM17, WM21, WM22, WM37, WM38, WM39, WM124, WM126, WM144,
  addClone, addExPlayers, ageFactor, applyCommand, careerWorld, createCareer, drawWorld, emptyWorld, openEconomy, exPlayerCandidates, assignShirts, buildDerived, offence, openingLineups, resistance, teamPhases, buildPackIndex, chooseDraftPick, createWorld, currentAttributes, deriveClone, drawCoaches, managersOf, seedFamiliarity,
  draftOnClock, draftOrder, draftScore, draftStep, draftTiers, draftTurn, freeAgents, replay, runDraft, samplePool, seedAcademy, seedFourLeagueWorld, seedWorld,
  slotValue, startDraft, stream, worldHash, type DraftState,
  type Clone, type CloneId, type ClubId, type Command, type Derived, type DnaId, type EngineEvent, type PackIndex, type Rejection, type Role, type Rng, type Session, type Slot, type World,
} from '../../packages/engine/src/index.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const ROLES: Role[] = ['P', 'D', 'M', 'F']
const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
const POOL = Object.fromEntries(ROLES.map((r) => [r, Math.round(WM15.quota[r] * LEAGUE_SIZE * WM12.factor)])) as Record<Role, number>

function when(row: SpecRow): Map<string, string> {
  return new Map(row.when.split('; ').map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]))
}
const need = (m: Map<string, string>, k: string) => {
  const v = m.get(k)
  assert.ok(v !== undefined, `when cell has no ${k}=`)
  return v
}
// `prefix-1…prefix-50` → the 50 seeds.
function seedRange(s: string): string[] {
  const [a, b] = s.split('…')
  const pre = a.slice(0, a.lastIndexOf('-') + 1)
  const from = Number(a.slice(pre.length)), to = Number(b.slice(pre.length))
  return Array.from({ length: to - from + 1 }, (_, i) => `${pre}${from + i}`)
}
// `72 P, 192 D, …` in an expect cell.
const perRoleIn = (text: string) => Object.fromEntries(ROLES.map((r) => [r, Number(new RegExp(`(\\d+) ${r}\\b`).exec(text)![1])]))

let officialPack: PackIndex | null = null
export function official(): PackIndex {
  if (!officialPack) {
    const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json'), 'utf8')) as RuntimePack
    officialPack = buildPackIndex(runtime, 'official')
  }
  return officialPack
}

let clubsFile: AlmanacClubs | null = null
export const almanacClubs = () => (clubsFile ??= JSON.parse(fs.readFileSync(path.join(ROOT, 'build/almanac', ALMANAC_CLUBS_FILE), 'utf8')) as AlmanacClubs)

// The four-league world of `seed` on the official pack (WM-124, WM-125), drawn from stream(seed, 'world'), with each club's
// ex-players (WM-144) and no other clone; `before` clones DNA ahead of the stage.
function fourLeagues(seed: string, before: (w: World, pack: PackIndex) => void = () => {}) {
  const pack = official()
  const shape = drawWorld(pack, stream(seed, 'world'))
  const w = emptyWorld(pack, { seed, userClubId: shape.leagues[0].clubIds[0], shape })
  before(w, pack)
  const taken = addExPlayers(w, pack, exPlayerCandidates(pack, almanacClubs()))
  return { pack, w, taken }
}
// WM-124 read here: a country's league, Novus Orbis (the last) for a country no area names.
const leagueOfCountry = (country: string) => {
  const l = WM124.areas.findIndex((a) => (a as readonly string[]).includes(country))
  return l < 0 ? WM124.areas.length : l
}
const heritageOf = (pack: PackIndex, k: ClubId) => pack.clubById.get(k)!.heritage
const heritageOrder = (pack: PackIndex, ks: readonly ClubId[]) => [...ks].sort((a, b) => heritageOf(pack, b) - heritageOf(pack, a) || a - b)
const ascending = (ks: readonly ClubId[]) => [...ks].sort((a, b) => a - b)
// `2 GK, 6 DEF, 6 MID and 4 FW` in an expect cell, by role.
function placesIn(text: string): Record<Role, number> {
  const [, p, d, m, f] = /(\d+) GK, (\d+) DEF, (\d+) MID and (\d+) FW/.exec(text)!
  return { P: Number(p), D: Number(d), M: Number(m), F: Number(f) }
}
// Each world club's ex-players read from clubs.json: the people of the legends listed at one of its originals, ascending.
function candidatesOf(pack: PackIndex, clubs: readonly ClubId[]): Map<ClubId, DnaId[]> {
  const out = new Map<ClubId, DnaId[]>()
  for (const k of clubs) {
    const originals = new Set(pack.clubById.get(k)!.originals)
    const people = pack.pack.players.filter((p) => (almanacClubs().legends[String(p.id)] ?? []).some((c) => originals.has(c))).map((p) => p.person as DnaId)
    out.set(k, [...new Set(people)].sort((a, b) => a - b))
  }
  return out
}
// A WM-13 age: one uniform picks the band by its share, then a whole year of it.
function wm13Age(rng: Rng): number {
  let u = rng.next() * 100
  for (const band of WM13.bands) {
    if (u < band.pct) return rng.int(band.from, band.to)
    u -= band.pct
  }
  const last = WM13.bands.at(-1)!
  return rng.int(last.from, last.to)
}

const world = (seed: string, pack: PackIndex = synthetic, userClubId: ClubId = pack.league.clubIds[0]) => createWorld(pack, { seed, userClubId })
const clonesOf = (w: World) => Object.values(w.clones)
const ageIn = (w: World, c: Clone) => w.season - c.birthSeason
const NO_SHIFT = { devShift: 0, declineMult: 1, growthYears: 0, declineDelay: 0 }
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} vs ${b}`)

function assertQuota(w: World, pack: PackIndex) {
  for (const club of pack.league.clubIds) {
    const counts = Object.fromEntries(ROLES.map((r) => [r, 0])) as Record<Role, number>
    for (const c of clonesOf(w)) if (c.clubId === club && ageIn(w, c) >= 16) counts[c.role]++
    assert.deepEqual(counts, { ...WM15.quota }, `club ${club}`)
  }
}

// Slot value at full proficiency from the WM-21 and WM-22 tables.
function independentSlotValue(values: ArrayLike<number>, slot: Slot): number {
  const phases = Object.values(WM21.weights).map((ws) => {
    let s = 0, t = 0
    for (const [a, w] of Object.entries(ws)) { s += w * values[ATTR_INDEX[a as keyof typeof ATTR_INDEX]]; t += w }
    return s / t
  })
  let s = 0, t = 0
  WM22.slots[slot].forEach((w, i) => { s += w * phases[i]; t += w })
  return s / t
}

// A copy of `src` with a new id and the given hidden values; current visible values stay equal at 27.
function hiddenCopy(w: World, d: Derived, src: Clone, high: boolean): Clone {
  const potential = Uint8Array.from(src.potential)
  const [lo, hi] = CATEGORY_SLICE.intangibles
  for (let k = lo; k < hi; k++) potential[k] = high ? 250 : 7
  const c: Clone = {
    ...src, id: w.nextCloneId++ as CloneId, potential, fidelity: high ? 1 : 0.8, devShift: high ? 1 : 0, declineMult: high ? 0.6 : 1.4,
  }
  w.clones[c.id] = c
  clubsChanged(w)
  deriveClone(w, d, c.id)
  return c
}

// A four-league career on the official pack: createCareer with `league`, the club `pick` chooses among that league's 40
// in careerWorld(pack, seed), and clubs.json.
function worldCareer(seed: string, league: number, pick: (pack: PackIndex, clubs: readonly ClubId[]) => ClubId): Session {
  const pack = official()
  const userClubId = pick(pack, careerWorld(pack, seed).leagues[league].clubIds)
  const s = createCareer(pack, { seed, league, userClubId, clubs: almanacClubs(), ...testUser(pack) })
  assert.ok(!('error' in s), `createCareer refused club ${userClubId} of league ${league}: ${JSON.stringify(s)}`)
  return s
}
function command(s: Session, cmd: Command): EngineEvent[] {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}
// A rejection with `code` that leaves worldHash, journal and version as they were.
function refused(s: Session, cmd: Command, code: Rejection['code']) {
  const before = [worldHash(s.world), s.journal.length, s.version]
  const r = applyCommand(s, cmd)
  assert.ok(!r.ok, `${cmd.type} was accepted, expected ${code}`)
  assert.equal(r.rejection.code, code)
  assert.deepEqual([worldHash(s.world), s.journal.length, s.version], before, `${cmd.type} changed the session`)
}
const roleCounts = (cs: readonly Clone[]) => Object.fromEntries(ROLES.map((r) => [r, cs.filter((c) => c.role === r).length])) as Record<Role, number>

// WM-220 recomputed on the session before the n-th redraw-squad: the clones that come, in order (a grown clone with its DNA and
// age), and the clones that leave the world.
function redrawn(s: Session, candidates: readonly DnaId[], n: number) {
  const { world: w, pack } = s
  const club = w.userClubId!
  const mine = clonesOf(w).filter((c) => c.clubId === club).sort((a, b) => a.id - b.id)
  const leaving = new Set(mine.map((c) => c.id))
  const clubAfter = (c: Clone) => (leaving.has(c.id) ? null : c.clubId)
  const cloneOf = new Map(clonesOf(w).map((c) => [c.dnaId, c]))
  const roleOf = (d: DnaId) => pack.dnaById.get(d)!.role as Role
  const rng = stream(w.seed, 'ex-players', club, n)
  const list = [...candidates]
  rng.shuffle(list)
  const open = { ...WM144.places } as Record<Role, number>
  const taken: DnaId[] = []
  for (const d of list) {
    const c = cloneOf.get(d)
    if (open[roleOf(d)] === 0 || (c && clubAfter(c) !== null)) continue
    open[roleOf(d)]--
    taken.push(d)
  }
  const again = new Set(taken), own = new Set(candidates)
  const spares = mine.filter((c) => own.has(c.dnaId) && !again.has(c.dnaId))
  const came: { id: CloneId; dnaId?: DnaId; age?: number }[] = []
  const removed: CloneId[] = []
  let next = w.nextCloneId
  for (const d of taken) {
    const c = cloneOf.get(d)
    if (c) { came.push({ id: c.id, dnaId: d }); continue }
    const k = spares.findIndex((x) => x.role === roleOf(d))
    assert.ok(k >= 0, `no clone of role ${roleOf(d)} left to grow DNA ${d} in place of`)
    removed.push(spares.splice(k, 1)[0].id)
    came.push({ id: next++ as CloneId, dnaId: d, age: wm13Age(rng) })
  }
  const fill = stream(w.seed, 'fill', club, n)
  const joined = new Set(came.map((x) => x.id)), gone = new Set(removed)
  for (const r of ROLES) {
    const free = clonesOf(w).filter((c) => c.role === r && clubAfter(c) === null && !joined.has(c.id) && !gone.has(c.id) && ageIn(w, c) >= WM39.eligibleAge)
      .map((c) => c.id).sort((a, b) => a - b)
    for (let k = 0; k < open[r]; k++) came.push({ id: free.splice(Math.floor(fill.next() * free.length), 1)[0] })
  }
  return { came, removed }
}

/** The hash of a world without its newspaper: publication changes nothing else (NWS-007), and createWorld has no press. */
const hashOf = (w: World): string => { const { press: _, ...rest } = w; return worldHash(rest as World) }

export const rows: RowExecutors = {
  'DRF-001'(row) {
    const w = world(need(when(row), 'seed'))
    const counts = Object.fromEntries(ROLES.map((r) => [r, 0]))
    for (const c of clonesOf(w)) if (ageIn(w, c) >= 18) counts[c.role]++
    assert.deepEqual(counts, POOL)
    assert.deepEqual(POOL, perRoleIn(row.expect))
  },

  'DRF-002'(row) {
    const ages = seedRange(need(when(row), 'seeds')).flatMap((seed) => samplePool(synthetic, seed).map((p) => p.age))
    assert.equal(ages.length, 50 * Object.values(POOL).reduce((s, x) => s + x, 0))
    for (const band of WM13.bands) {
      const inBand = ages.filter((a) => a >= band.from && a <= band.to)
      const share = inBand.length / ages.length
      assert.ok(Math.abs(share - band.pct / 100) <= 0.02, `band ${band.from}–${band.to}: share ${share.toFixed(4)}`)
      for (let a = band.from; a <= band.to; a++) assert.ok(inBand.includes(a), `age ${a} never drawn`)
    }
    assert.equal(ages.filter((a) => !WM13.bands.some((b) => a >= b.from && a <= b.to)).length, 0, 'an age outside every band')
  },

  'DRF-003'(row) {
    for (const seed of need(when(row), 'seeds').split(',')) {
      const ids = clonesOf(world(seed)).map((c) => c.dnaId)
      assert.equal(new Set(ids).size, ids.length, `seed ${seed}: a DNA id belongs to two clones`)
    }
  },

  'DRF-004'(row) {
    assertQuota(world(need(when(row), 'seed')), synthetic)
  },

  'DRF-005'(row) {
    const w = world(need(when(row), 'seed'))
    const free = freeAgents(w).map((c) => c.id).sort((a, b) => a - b)
    const expected = clonesOf(w).filter((c) => c.clubId === null && ageIn(w, c) >= 16).map((c) => c.id).sort((a, b) => a - b)
    assert.deepEqual(free, expected)
    const drafted = Object.values(WM15.quota).reduce((s, x) => s + x, 0) * LEAGUE_SIZE
    assert.equal(free.length, Object.values(POOL).reduce((s, x) => s + x, 0) - drafted)
    assert.equal(free.length, 100)
    for (const id of free) assert.ok(ageIn(w, w.clones[id]) >= 18)
    for (const c of clonesOf(w)) if (ageIn(w, c) < 16) assert.notEqual(c.clubId, null, `academy clone ${c.id} has no club`)
  },

  'DRF-006'(row) {
    const seed = need(when(row), 'seed')
    const w = world(seed)
    const d = buildDerived(w)
    const order = [...synthetic.league.clubIds]
    stream(seed, 'academy-seed').shuffle(order)
    for (const age of WM15.academy.ages) {
      const cohort = clonesOf(w).filter((c) => ageIn(w, c) === age)
      assert.equal(cohort.length, WM15.academy.cohort, `cohort aged ${age}`)
      const roles = Object.fromEntries(ROLES.map((r) => [r, cohort.filter((c) => c.role === r).length]))
      assert.deepEqual(roles, { ...WM37.split })
      const ranked = [...cohort].sort((a, b) => draftScore(w, d, b.id) - draftScore(w, d, a.id) || a.id - b.id)
      ranked.forEach((c, i) => assert.equal(c.clubId, order[i % LEAGUE_SIZE], `cohort ${age}, pick ${i + 1}`))
    }
  },

  'DRF-007'(row) {
    const seed = need(when(row), 'seed')
    const w = seedWorld(synthetic, { seed, userClubId: synthetic.league.clubIds[0] })
    const d = buildDerived(w)
    let s = startDraft(w)
    let picks = 0
    while (!s.done) {
      const clock = draftOnClock(w, s)!
      const role = WM16.rounds[s.cursor.round]
      const expected = clonesOf(w).filter((c) => c.clubId === null && c.role === role && ageIn(w, c) >= WM39.eligibleAge).map((c) => c.id).sort((a, b) => a - b)
      assert.deepEqual(clock.options, expected, `options at pick ${picks + 1}`)
      let best = expected[0]
      for (const id of expected) {
        if (draftScore(w, d, id) > draftScore(w, d, best) || (draftScore(w, d, id) === draftScore(w, d, best) && id < best)) best = id
      }
      s = draftStep(w, s, (club, options) => {
        const pick = chooseDraftPick(w, d, club, options)
        assert.equal(pick, best, `pick ${picks + 1}`)
        return pick
      })
      picks++
    }
    assert.equal(picks, WM16.rounds.length * LEAGUE_SIZE)
    const adult = clonesOf(w).find((c) => ageIn(w, c) >= WM10.adultAge)!
    const twin: Clone = { ...adult, id: w.nextCloneId++ as CloneId, potential: Uint8Array.from(adult.potential) }
    w.clones[twin.id] = twin
    clubsChanged(w)
    deriveClone(w, d, twin.id)
    assert.equal(draftScore(w, d, twin.id), draftScore(w, d, adult.id))
    assert.equal(chooseDraftPick(w, d, synthetic.league.clubIds[0], [twin.id, adult.id]), adult.id)
  },

  'DRF-008'(row) {
    const roles = /rounds take (.+?) in turn/.exec(row.expect)![1].split(', ')
    assert.deepEqual(roles.map((r) => ({ GK: 'P', DEF: 'D', MID: 'M', FW: 'F' })[r]), [...WM16.rounds])
    const orders: string[] = []
    for (const seed of need(when(row), 'seeds').split(',')) {
      const w = seedWorld(synthetic, { seed, userClubId: synthetic.league.clubIds[0] })
      const d = buildDerived(w)
      const order = ascending(synthetic.league.clubIds)
      stream(seed, 'draft').shuffle(order)
      orders.push(order.join(','))
      const took = WM16.rounds.map(() => new Map<ClubId, number>())
      let s = startDraft(w)
      while (!s.done) {
        const { round, turn } = s.cursor
        const seq = round % 2 === 0 ? order : [...order].reverse()
        assert.equal(draftOnClock(w, s)!.clubId, seq[turn], `${seed}: round ${round + 1} turn ${turn}`)
        s = draftStep(w, s, (club, options) => {
          const id = chooseDraftPick(w, d, club, options)
          assert.equal(w.clones[id].role, WM16.rounds[round], `${seed}: round ${round + 1}`)
          took[round].set(club, (took[round].get(club) ?? 0) + 1)
          return id
        })
      }
      for (const [r, m] of took.entries()) assert.deepEqual(ascending([...m.keys()]), ascending(synthetic.league.clubIds), `${seed}: round ${r + 1}`)
      for (const m of took) assert.ok([...m.values()].every((n) => n === 1), `${seed}: a club picked twice in a round`)
    }
    assert.notEqual(orders[0], orders[1], 'two seeds gave one order')
  },

  'DRF-009'(row) {
    const w0 = when(row)
    const seed = need(w0, 'seed')
    const userClub = synthetic.league.clubIds[6]
    const reference = world(seed, synthetic, userClub)
    const w = seedWorld(synthetic, { seed, userClubId: userClub })
    const d = buildDerived(w)
    const ai = (club: ClubId, options: CloneId[]) => chooseDraftPick(w, d, club, options)
    const isUser = (club: ClubId) => club === userClub
    let s = startDraft(w), stops = 0
    for (;;) {
      s = runDraft(w, s, ai, isUser)
      if (s.done) break
      assert.equal(draftOnClock(w, s)!.clubId, userClub)
      assert.equal(s.cursor.round, stops, 'one stop a round')
      assert.deepEqual(runDraft(w, s, ai, isUser).cursor, s.cursor, 'a halted draft moved')
      stops++
      s = draftStep(w, s, ai)
    }
    assert.equal(stops, WM16.rounds.length)
    seedAcademy(synthetic, w, d)
    drawCoaches(synthetic, w)                      // then the fixture's coach clones (DEC-77)
    seedFamiliarity(w, managersOf(w, synthetic))  // WM-254: every club knows its manager's formations before the first choice
    assignShirts(w, openingLineups(w, d, undefined, undefined, managersOf(w, synthetic)).lineups) // createWorld numbers the elevens under the managers (WM-147, WM-228)
    openEconomy(w, d)                              // then the season-1 contracts and market values
    w.phase = { kind: 'summer-window', day: 1 }   // createWorld opens the summer window after the draft (WM-91)
    assert.equal(worldHash(w), worldHash(reference))
  },

  'DRF-010'(row) {
    const w = world(need(when(row), 'seed'))
    const d = buildDerived(w)
    let adults = 0, youths = 0
    const scores = new Map<CloneId, number>()
    for (const c of clonesOf(w)) {
      const current = currentAttributes(c, w.season)
      const now = independentSlotValue(current, c.mainPosition)
      close(slotValue(d, c.id, c.mainPosition), now, `clone ${c.id} slot value`)
      const age = ageIn(w, c)
      if (age >= WM10.adultAge) {
        close(draftScore(w, d, c.id), now, `clone ${c.id} adult score`)
        adults++
      } else {
        const projected = Float64Array.from(current)
        for (const cat of VISIBLE_CATEGORIES) {
          const [lo, hi] = CATEGORY_SLICE[cat]
          for (let k = lo; k < hi; k++) projected[k] = Math.min(255, current[k] / ageFactor(cat, age, NO_SHIFT))
        }
        close(draftScore(w, d, c.id), WM10.nowWeight * (now + independentSlotValue(projected, c.mainPosition)), `clone ${c.id} youth score`)
        youths++
      }
      scores.set(c.id, draftScore(w, d, c.id))
    }
    assert.ok(adults > 100 && youths > 100, `${adults} adults, ${youths} youths`)
    // WM-10: no hidden value and no draw. The seed and every hidden value change; the Derived keeps the current values.
    w.seed = `${w.seed}-other`
    for (const c of clonesOf(w)) {
      c.potential = c.potential.map((x) => Math.max(1, 255 - x)) as typeof c.potential
      c.realisation = 1.83 - c.realisation
      c.devShift = -c.devShift
    }
    d.scores.clear()
    for (const c of clonesOf(w)) assert.equal(draftScore(w, d, c.id), scores.get(c.id), `clone ${c.id} reads a hidden value or a draw`)
  },

  'DRF-011'(row) {
    const pack = official()
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    const sds = seedRange(need(when(row), 'seeds')).map((seed) => {
      const w = world(seed, pack)
      const d = buildDerived(w)
      const { means, lineups } = openingLineups(w, d)
      const s = pack.league.clubIds.map((k) => {
        const p = teamPhases(w, d, lineups[k])
        return Math.log(offence(p) / means.offence) + Math.log(resistance(p) / means.resistance)
      })
      const m = mean(s)
      return Math.sqrt(mean(s.map((x) => (x - m) ** 2)))
    })
    assert.equal(sds.length, 20)
    const avg = mean(sds)
    assert.ok(avg >= WM17.min && avg <= WM17.max, `mean spread ${avg.toFixed(4)} outside ${WM17.min}–${WM17.max}`)
  },

  'DRF-012'(row) {
    const [a, b, c] = need(when(row), 'seeds').split(',').map((seed) => worldHash(world(seed)))
    assert.match(a, /^[0-9a-f]{32}$/)
    assert.equal(a, b)
    assert.notEqual(a, c)
  },

  'DRF-013'(row) {
    const small = buildPackIndex(syntheticRuntimePack({ perRole: { P: 71 } }), 'small')
    assert.throws(() => world(need(when(row), 'seed'), small), /pack-too-small/)
  },

  'DRF-014'(row) {
    const w = world(need(when(row), 'seed'))
    const d = buildDerived(w)
    const src = clonesOf(w).find((c) => ageIn(w, c) === 27)!
    const club = synthetic.league.clubIds[0]
    for (const lowIdHigh of [true, false]) {
      const first = hiddenCopy(w, d, src, lowIdHigh)
      const second = hiddenCopy(w, d, src, !lowIdHigh)
      assert.equal(draftScore(w, d, first.id), draftScore(w, d, second.id))
      assert.equal(chooseDraftPick(w, d, club, [second.id, first.id]), first.id)
    }
  },

  'DRF-015'(row) {
    const pack = official()
    const w = world(need(when(row), 'seed'), pack)
    assertQuota(w, pack)
    assert.equal(freeAgents(w).length, 100)
  },

  'DRF-016'(row) {
    const seed = need(when(row), 'seed')
    const pack = official()
    const { w } = fourLeagues(seed)
    const [leagues, size] = [Number(/(\d+) leagues/.exec(row.expect)![1]), Number(/(\d+) clubs/.exec(row.expect)![1])]
    assert.equal(w.leagues.length, leagues)
    // The draw recomputed: per league, its area's clubs with a legend in ascending id, one uniform per club drawn against the
    // heritage still in the hat.
    const rng = stream(seed, 'world')
    const all = [...pack.pack.fictionalClubs].sort((a, b) => a.id - b.id)
    for (let l = 0; l < leagues; l++) {
      const hat = all.filter((c) => c.heritage >= 1 && leagueOfCountry(c.country) === l)
      const drawn: ClubId[] = []
      for (let k = 0; k < size; k++) {
        const u = rng.next() * hat.reduce((s, c) => s + c.heritage, 0)
        let cum = 0, i = 0
        while ((cum += hat[i].heritage) <= u) i++
        drawn.push(hat.splice(i, 1)[0].id as ClubId)
      }
      assert.deepEqual(w.leagues[l].clubIds, ascending(drawn), `league ${l}`)
      for (const k of w.leagues[l].clubIds) assert.equal(leagueOfCountry(pack.clubById.get(k)!.country), l, `club ${k} outside its area`)
    }
    assert.equal(new Set(w.leagues.flatMap((v) => v.clubIds)).size, leagues * size)
    assert.deepEqual(w.divisions.map((v) => v.clubIds.length), Array(2 * leagues).fill(size / 2))
    assert.deepEqual(ascending(Object.keys(w.clubs).map(Number) as ClubId[]), ascending(w.leagues.flatMap((v) => v.clubIds)))
  },

  'DRF-017'(row) {
    const pack = official()
    for (const seed of seedRange(need(when(row), 'seeds'))) {
      const { w } = fourLeagues(seed)
      w.leagues.forEach((league, l) => {
        const order = heritageOrder(pack, league.clubIds)
        const half = order.length / 2
        assert.deepEqual(w.divisions[2 * l].clubIds, ascending(order.slice(0, half)), `${seed} league ${l} Prima`)
        assert.deepEqual(w.divisions[2 * l + 1].clubIds, ascending(order.slice(half)), `${seed} league ${l} Secunda`)
        assert.deepEqual(order.map((k) => w.rank[k]), order.map((_, i) => i), `${seed} league ${l} rank`)
      })
    }
  },

  'DRF-018'(row) {
    const seed = need(when(row), 'seed')
    const { pack, w, taken } = fourLeagues(seed)
    const places = placesIn(row.expect)
    const rounds = Object.values(places).reduce((s, x) => s + x, 0)
    // WM-144 recomputed: shuffle each club's ex-players once, then snake rounds over the heritage order of every world club.
    const order = heritageOrder(pack, w.divisions.flatMap((v) => v.clubIds))
    const cands = candidatesOf(pack, order)
    const state = new Map(order.map((k) => {
      const rng = stream(seed, 'ex-players', k)
      const list = [...cands.get(k)!]
      rng.shuffle(list)
      return [k, { rng, list, open: { ...places } }]
    }))
    const living = new Set<DnaId>()
    const expected: { dnaId: DnaId; clubId: ClubId; age: number }[] = []
    for (let r = 0; r < rounds; r++) {
      for (const k of r % 2 === 0 ? order : [...order].reverse()) {
        const c = state.get(k)!
        const at = c.list.findIndex((d) => !living.has(d) && c.open[pack.dnaById.get(d)!.role as Role] > 0)
        if (at < 0) continue
        const [d] = c.list.splice(0, at + 1).slice(-1)
        c.open[pack.dnaById.get(d)!.role as Role]--
        living.add(d)
        expected.push({ dnaId: d, clubId: k, age: wm13Age(c.rng) })
      }
    }
    assert.deepEqual(taken.map((id) => ({ dnaId: w.clones[id].dnaId, clubId: w.clones[id].clubId, age: ageIn(w, w.clones[id]) })), expected)
    for (const k of order) {
      const held: Record<Role, number> = { P: 0, D: 0, M: 0, F: 0 }
      for (const c of clonesOf(w)) if (c.clubId === k) {
        held[c.role]++
        assert.ok(cands.get(k)!.includes(c.dnaId), `clone ${c.id} never played for club ${k}`)
      }
      for (const r of ROLES) assert.ok(held[r] <= places[r], `club ${k}: ${held[r]} ${r}`)
    }
  },

  'DRF-019'(row) {
    const [a, b] = need(when(row), 'seeds').split(',')
    const first = fourLeagues(a)
    // The same clubs under another seed: only the ex-players' streams change.
    const other = emptyWorld(first.pack, { seed: b, userClubId: first.w.userClubId!, shape: { leagues: first.w.leagues, divisions: first.w.divisions, rank: first.w.rank } })
    addExPlayers(other, first.pack, exPlayerCandidates(first.pack, almanacClubs()))
    const namesAt = (w: World) => {
      const by = new Map<ClubId, string>()
      for (const k of Object.keys(w.clubs).map(Number) as ClubId[]) by.set(k, clonesOf(w).filter((c) => c.clubId === k).map((c) => c.dnaId).sort((x, y) => x - y).join(','))
      return by
    }
    const [x, y] = [namesAt(first.w), namesAt(other)]
    const share = Number(/(\d+)%/.exec(row.expect)![1]) / 100
    const differ = [...x.keys()].filter((k) => x.get(k) !== y.get(k)).length
    assert.ok(differ >= share * x.size, `${differ} of ${x.size} clubs drew other ex-players`)
  },

  'DRF-020'(row) {
    for (const seed of seedRange(need(when(row), 'seeds'))) {
      // The legend listed at the most clubs of this world is cloned before the stage.
      const held: { dna?: DnaId } = {}
      const { w } = fourLeagues(seed, (w0, p) => {
        const counts = new Map<DnaId, number>()
        for (const list of candidatesOf(p, w0.divisions.flatMap((v) => v.clubIds)).values()) for (const d of list) counts.set(d, (counts.get(d) ?? 0) + 1)
        held.dna = [...counts].sort((m, n) => n[1] - m[1] || m[0] - n[0])[0][0]
        addClone(w0, p, p.dnaById.get(held.dna)!, 25)
      })
      const dnas = clonesOf(w).map((c) => c.dnaId)
      assert.equal(new Set(dnas).size, dnas.length, `${seed}: a DNA has two living clones`)
      assert.equal(dnas.filter((d) => d === held.dna).length, 1, `${seed}: DNA ${held.dna} cloned again`)
    }
  },

  'DRF-021'(row) {
    const [a, b, c] = need(when(row), 'seeds').split(',').map((seed) => worldHash(fourLeagues(seed).w))
    assert.match(a, /^[0-9a-f]{32}$/)
    assert.equal(a, b)
    assert.notEqual(a, c)
  },

  'DRF-022'(row) {
    const places = placesIn(row.expect)
    assert.deepEqual(places, { ...WM16.start })
    for (const seed of need(when(row), 'seeds').split(',')) {
      const w = seedWorld(synthetic, { seed, userClubId: synthetic.league.clubIds[0] })
      // The fill recomputed on the pool alone: clubs in ascending id, roles P, D, M, F, one uniform per place over the free
      // clones of the role still left, in ascending id.
      const free = Object.fromEntries(ROLES.map((r) => [r, clonesOf(w).filter((c) => c.role === r && ageIn(w, c) >= WM39.eligibleAge).map((c) => c.id).sort((a, b) => a - b)])) as Record<Role, CloneId[]>
      const rng = stream(seed, 'fill')
      const expected = new Map<CloneId, ClubId>()
      for (const k of ascending(synthetic.league.clubIds)) {
        for (const r of ROLES) {
          for (let n = 0; n < places[r]; n++) expected.set(free[r].splice(Math.floor(rng.next() * free[r].length), 1)[0], k)
        }
      }
      const atClubs = new Map(clonesOf(w).filter((c) => c.clubId !== null).map((c) => [c.id, c.clubId!]))
      assert.deepEqual([...atClubs].sort((a, b) => a[0] - b[0]), [...expected].sort((a, b) => a[0] - b[0]), `${seed}: the fill`)
      for (const k of synthetic.league.clubIds) {
        const held = Object.fromEntries(ROLES.map((r) => [r, clonesOf(w).filter((c) => c.clubId === k && c.role === r).length]))
        assert.deepEqual(held, places, `${seed}: club ${k}`)
      }
      assert.ok(clonesOf(w).every((c) => c.shirt === null), `${seed}: a number before the draft's end`)
    }
  },

  'DRF-023'(row) {
    const seed = need(when(row), 'seed')
    const { pack, w: exOnly, taken } = fourLeagues(seed)
    const w = seedFourLeagueWorld(pack, { seed, userClubId: exOnly.userClubId!, shape: exOnly, candidates: exPlayerCandidates(pack, almanacClubs()) })
    const clubs = Object.keys(w.clubs).length
    const total = Object.fromEntries(ROLES.map((r) => [r, Math.round(WM15.quota[r] * clubs * WM12.factor)]))
    assert.deepEqual(total, perRoleIn(row.expect))
    assert.deepEqual(Object.fromEntries(ROLES.map((r) => [r, clonesOf(w).filter((c) => c.role === r).length])), total)
    for (const id of taken) {
      assert.deepEqual([w.clones[id].dnaId, w.clones[id].clubId], [exOnly.clones[id].dnaId, exOnly.clones[id].clubId], `ex-player ${id}`)
    }
    const places = placesIn(row.expect)
    const exAt = new Set(taken)
    for (const k of Object.keys(w.clubs).map(Number) as ClubId[]) {
      const own = clonesOf(w).filter((c) => c.clubId === k)
      assert.deepEqual(Object.fromEntries(ROLES.map((r) => [r, own.filter((c) => c.role === r).length])), places, `club ${k}`)
      for (const r of ROLES) {
        const ids = own.filter((c) => c.role === r).map((c) => c.id)
        const fromPool = ids.filter((id) => !exAt.has(id))
        assert.ok(fromPool.every((id) => id > Math.max(0, ...taken)), `club ${k}: a pool clone before an ex-player`)
      }
    }
    const dnas = clonesOf(w).map((c) => c.dnaId)
    assert.equal(new Set(dnas).size, dnas.length, 'a DNA has two clones')
  },

  'DRF-024'(row) {
    const seed = need(when(row), 'seed')
    const { pack } = fourLeagues(seed)
    const shape = drawWorld(pack, stream(seed, 'world'))
    const w = emptyWorld(pack, { seed, userClubId: shape.leagues[0].clubIds[0], shape })
    const prima = ascending(shape.divisions.filter((_, k) => k % 2 === 0).flatMap((v) => v.clubIds))
    const secunda = ascending(shape.divisions.filter((_, k) => k % 2 === 1).flatMap((v) => v.clubIds))
    assert.deepEqual(draftTiers(w), [prima, secunda])
    for (const tiered of [WM126.tieredRounds, 3]) {
      const rng = stream(seed, 'draft')
      const [a, b] = [[...prima], [...secunda]]
      rng.shuffle(a); rng.shuffle(b)
      const all = ascending([...prima, ...secunda]); rng.shuffle(all)
      const expected = WM16.rounds.map((_, k) => {
        const rev = (o: ClubId[]) => (k % 2 === 0 ? o : [...o].reverse())
        return k < tiered ? [...rev(a), ...rev(b)] : rev(all)
      })
      assert.deepEqual(draftOrder(w, tiered), expected, `${tiered} tiered rounds`)
    }
    assert.match(row.expect, new RegExp(`first ${WM126.tieredRounds} rounds`))
  },

  'DRF-025'(row) {
    const seed = need(when(row), 'seed')
    const pack = official()
    const shape = drawWorld(pack, stream(seed, 'world'))
    const w = seedFourLeagueWorld(pack, { seed, userClubId: shape.leagues[0].clubIds[0], shape, candidates: exPlayerCandidates(pack, almanacClubs()) })
    const before = new Map(clonesOf(w).filter((c) => c.clubId !== null).map((c) => [c.id, c.clubId!]))
    const d = buildDerived(w)
    const took = WM16.rounds.map(() => new Map<ClubId, number>())
    let s = (w.phase as { kind: 'draft'; draft: DraftState }).draft
    while (!s.done) {
      const round = s.cursor.round
      s = draftStep(w, s, (club, options) => {
        const id = chooseDraftPick(w, d, club, options)
        assert.equal(w.clones[id].role, WM16.rounds[round])
        took[round].set(club, (took[round].get(club) ?? 0) + 1)
        return id
      })
    }
    const clubs = Object.keys(w.clubs).map(Number) as ClubId[]
    for (const m of took) assert.ok(m.size === clubs.length && [...m.values()].every((n) => n === 1), 'each club one pick a round')
    for (const k of clubs) {
      const own = clonesOf(w).filter((c) => c.clubId === k)
      assert.deepEqual(Object.fromEntries(ROLES.map((r) => [r, own.filter((c) => c.role === r).length])), { ...WM15.quota }, `club ${k}`)
    }
    for (const [id, k] of before) assert.equal(w.clones[id].clubId, k, `clone ${id} left its club in the draft`)
    const free = Number(/(\d+) clones left/.exec(row.expect)![1])
    assert.equal(freeAgents(w).length, free)
    assert.equal(free, clonesOf(w).length - clubs.length * Object.values(WM15.quota).reduce((a, b) => a + b, 0))
  },
  'DRF-026'(row) {
    const seed = need(when(row), 'seed')
    const s = worldCareer(seed, 0, (_, ks) => ks[0])
    command(s, { type: 'auto-complete-draft' })
    const w = s.world
    assert.equal(w.phase.kind, 'summer-window')
    const d = buildDerived(w)
    assert.deepEqual(perRoleIn(row.expect), { ...WM37.league.split })
    const rng = stream(seed, 'academy-seed')
    const orders = w.leagues.map((league) => {
      const order = ascending(league.clubIds)
      rng.shuffle(order)
      return order
    })
    const leagueOf = new Map(w.leagues.flatMap((v, l) => v.clubIds.map((k) => [k, l] as const)))
    orders.forEach((order, l) => {
      for (const age of WM15.academy.ages) {
        const cohort = clonesOf(w).filter((c) => ageIn(w, c) === age && c.clubId !== null && leagueOf.get(c.clubId) === l)
        assert.equal(cohort.length, WM37.league.perSeason, `league ${l}, cohort aged ${age}`)
        assert.deepEqual(roleCounts(cohort), { ...WM37.league.split }, `league ${l}, cohort aged ${age}`)
        const ranked = [...cohort].sort((a, b) => draftScore(w, d, b.id) - draftScore(w, d, a.id) || a.id - b.id)
        ranked.forEach((c, i) => assert.equal(c.clubId, order[i % order.length], `league ${l}, cohort ${age}, pick ${i + 1}`))
      }
    })
    const academy = clonesOf(w).filter((c) => ageIn(w, c) < WM39.eligibleAge)
    assert.equal(academy.length, w.leagues.length * WM15.academy.ages.length * WM37.league.perSeason, 'an academy clone outside the leagues\' cohorts')
    assert.ok(academy.every((c) => c.clubId !== null), 'an academy clone with no club')
  },

  'DRF-027'(row) {
    const seed = need(when(row), 'seed')
    const pack = official(), clubs = almanacClubs()
    const shape = careerWorld(pack, seed)
    assert.deepEqual(shape, drawWorld(pack, stream(seed, 'world')))
    const candidates = exPlayerCandidates(pack, clubs)
    shape.leagues.forEach((league, l) => {
      const user = heritageOrder(pack, league.clubIds)[0]
      const s = createCareer(pack, { seed, league: l, userClubId: user, clubs, ...testUser(pack) })
      assert.ok(!('error' in s), `league ${l}: ${'error' in s ? s.error : ''}`)
      assert.deepEqual([s.world.leagues, s.world.divisions, s.world.rank], [shape.leagues, shape.divisions, shape.rank], `league ${l}: another world`)
      const on = draftTurn(s.world, (s.world.phase as { kind: 'draft'; draft: DraftState }).draft)
      assert.ok(on && on.clubId === user && on.round === 0, `league ${l}: the user is not on the clock in the first round`)
      // The reference: the world before the draft, then the AI choice for every pick before the user's.
      const ref = seedFourLeagueWorld(pack, { seed, userClubId: user, shape, candidates, userManager: s.world.userManager! })
      const d = buildDerived(ref)
      let t = draftTurn(ref, (ref.phase as { kind: 'draft'; draft: DraftState }).draft)
      while (t && t.clubId !== user) {
        const id = chooseDraftPick(ref, d, t.clubId, t.options)
        t = draftTurn(ref, draftStep(ref, t.state, () => id))
      }
      assert.ok(t, `league ${l}: the reference draft ended before the user`)
      ref.phase = { kind: 'draft', draft: t.state }
      assert.equal(hashOf(s.world), worldHash(ref), `league ${l}`)
    })
    const first = shape.leagues[0].clubIds[0]
    // Compared as its error alone: a failing assertion on a whole Session prints the world, gigabytes of text.
    const outcome = (r: ReturnType<typeof createCareer>) => ('error' in r ? r : { error: 'none, a session' })
    for (const league of [4, -1, 1.5]) assert.deepEqual(outcome(createCareer(pack, { seed, league, userClubId: first, clubs, ...testUser(pack) })), { error: 'unknown-league' }, `league ${league}`)
    assert.deepEqual(outcome(createCareer(pack, { seed, league: 0, userClubId: shape.leagues[1].clubIds[0], clubs, ...testUser(pack) })), { error: 'unknown-club' }, 'a club of league 1')
    const inWorld = new Set(shape.leagues.flatMap((v) => v.clubIds))
    const outside = ascending([...pack.clubById.keys()]).find((k) => !inWorld.has(k))
    assert.ok(outside !== undefined, 'every pack club is in the world')
    assert.deepEqual(outcome(createCareer(pack, { seed, league: 0, userClubId: outside, clubs, ...testUser(pack) })), { error: 'unknown-club' }, `club ${outside} outside the world`)
  },

  'DRF-028'(row) {
    const seed = need(when(row), 'seed')
    const s = worldCareer(seed, 2, (pack, ks) => heritageOrder(pack, ks).at(-1)!)
    command(s, { type: 'auto-complete-draft' })
    const w = s.world
    const quota = perRoleIn(row.expect)
    assert.deepEqual(quota, { ...WM15.quota })
    const academyAges = WM15.academy.ages.flatMap((a) => Array<number>(WM38.rounds).fill(a))
    const clubs = Object.keys(w.clubs).map(Number) as ClubId[]
    assert.equal(clubs.length, 160)
    for (const k of clubs) {
      const own = clonesOf(w).filter((c) => c.clubId === k)
      assert.deepEqual(roleCounts(own.filter((c) => ageIn(w, c) >= WM39.eligibleAge)), quota, `club ${k}`)
      assert.deepEqual(own.filter((c) => ageIn(w, c) < WM39.eligibleAge).map((c) => ageIn(w, c)).sort((a, b) => a - b), academyAges, `club ${k}: academy`)
      const shirts = own.map((c) => c.shirt)
      assert.ok(shirts.every((n) => n !== null && Number.isInteger(n) && n >= 1 && n <= 99), `club ${k}: a number outside 1–99`)
      assert.equal(new Set(shirts).size, shirts.length, `club ${k}: two clones share a number`)
    }
    assert.ok(clonesOf(w).every((c) => c.clubId !== null || c.shirt === null), 'a free clone wears a number')
    const names = clonesOf(w).map((c) => `${c.name.firstName} ${c.name.dnaCode}-${c.name.generation}`)
    assert.equal(new Set(names).size, names.length, 'two clones share a name')
    const dnas = clonesOf(w).map((c) => c.dnaId)
    assert.equal(new Set(dnas).size, dnas.length, 'a DNA has two clones')
  },

  'DRF-029'(row) {
    const seed = need(when(row), 'seed')
    const pack = official()
    const shape = careerWorld(pack, seed)
    assert.deepEqual(placesIn(row.expect), { ...WM144.places })
    const total = perRoleIn(row.expect)
    // The candidates read from clubs.json here; the first club has the most in league 0, the second the fewest in league 3.
    const pick = (l: number, most: boolean) => {
      const m = candidatesOf(pack, shape.leagues[l].clubIds)
      const n = (k: ClubId) => m.get(k)!.length
      return { league: l, club: [...m.keys()].sort((a, b) => (most ? n(b) - n(a) : n(a) - n(b)) || a - b)[0], candidates: m }
    }
    let grown = 0
    for (const { league, club, candidates } of [pick(0, true), pick(3, false)]) {
      const made = createCareer(pack, { seed, league, userClubId: club, clubs: almanacClubs(), ...testUser(pack) })
      assert.ok(!('error' in made))
      const s: Session = made
      const own = candidates.get(club)!
      assert.deepEqual(s.exPlayers?.get(club) ?? [], own, `club ${club}: the session's candidates`)
      for (let n = 1; n <= 2; n++) {
        const w = s.world
        const before = new Map(clonesOf(w).map((c) => [c.id, c.clubId]))
        const squadBefore = clonesOf(w).filter((c) => c.clubId === club).map((c) => c.id).sort((a, b) => a - b)
        const want = redrawn(s, own, n)
        assert.deepEqual(command(s, { type: 'redraw-squad' }), [{ type: 'squad-redrawn', clubId: club, cloneIds: want.came.map((x) => x.id) }], `club ${club}, redraw ${n}`)
        for (const x of want.came) {
          const c = w.clones[x.id]
          assert.equal(c.clubId, club)
          if (x.dnaId !== undefined) assert.equal(c.dnaId, x.dnaId)
          if (x.age !== undefined) { assert.equal(ageIn(w, c), x.age, `grown clone ${c.id}`); if (league === 0) grown++ }
        }
        for (const id of want.removed) assert.equal(w.clones[id], undefined, `clone ${id} still in the world`)
        const squad = clonesOf(w).filter((c) => c.clubId === club)
        assert.deepEqual(squad.map((c) => c.id).sort((a, b) => a - b), want.came.map((x) => x.id).sort((a, b) => a - b))
        assert.deepEqual(roleCounts(squad), { ...WM144.places })
        assert.notDeepEqual(squad.map((c) => c.id).sort((a, b) => a - b), squadBefore, `club ${club}, redraw ${n}: the same squad`)
        for (const [id, k] of before) if (k !== null && k !== club) assert.equal(w.clones[id]?.clubId, k, `clone ${id} left club ${k}`)
        assert.deepEqual(roleCounts(clonesOf(w)), total, `club ${club}, redraw ${n}: the clones per role`)
        const dnas = clonesOf(w).map((c) => c.dnaId)
        assert.equal(new Set(dnas).size, dnas.length, 'a DNA has two clones')
      }
      command(s, { type: 'auto-draft-pick' })
      refused(s, { type: 'redraw-squad' }, 'wrong-phase')
    }
    assert.ok(grown > 0, 'the first club grew no clone')
  },

  'DRF-030'(row) {
    const [a, b, c] = need(when(row), 'seeds').split(',')
    const pack = official()
    const options = (seed: string) => ({ seed, league: 1, userClubId: heritageOrder(pack, careerWorld(pack, seed).leagues[1].clubIds)[0], clubs: almanacClubs(), ...testUser(pack) })
    const run = (seed: string) => {
      const s = createCareer(pack, options(seed))
      assert.ok(!('error' in s))
      const hashes = [worldHash(s.world)]
      for (let k = 0; k < 2; k++) { command(s, { type: 'redraw-squad' }); hashes.push(worldHash(s.world)) }
      command(s, { type: 'auto-complete-draft' })
      hashes.push(worldHash(s.world))
      return { s, hashes }
    }
    const x = run(a), y = run(b)
    assert.deepEqual(x.hashes, y.hashes)
    assert.equal(new Set(x.hashes).size, x.hashes.length, 'a step left the world as it was')
    assert.equal(worldHash(replay(pack, options(a), x.s.journal).world), x.hashes.at(-1), 'replay')
    const other = createCareer(pack, options(c))
    assert.ok(!('error' in other))
    assert.notEqual(worldHash(other.world), x.hashes[0])
  },
}
