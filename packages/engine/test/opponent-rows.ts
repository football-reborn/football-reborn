// WM-255: an AI club chooses its kick-off formation with its opponent in view. The reference here is written from the
// rule's text, with its own cover, matchup and preferred terms and its own lean gains; COA-028 and COA-030 run it against the
// kick-off lineups the engine fields, and COA-029 checks the rule's pure parts. Run by opponent.test.ts and specs/adapters/coaches.ts.
import assert from 'node:assert/strict'

import * as C from '../src/chain.ts'
import {
  FIRST_CUP, FORMATION_IDS, WM18, WM151, WM154, WM254, applyCommand, autoLineup, buildDerived, buildPackIndex, careerWorld, clubStrength,
  createCareer, formationLineups, knownFormations, leagueDivisions, managersOf, matchdayLineups, nextStep, pendingDecisions, runQuery, slotLine, teamPhases, worldHash,
  type ChainMeans, type ClubId, type Command, type Competition, type Derived, type FormationId, type LeagueMeans, type Lineup, type ManagerTerms, type Managers,
  type MatchState, type Session, type Slot, type Tactics, type World,
} from '../src/index.ts'
import { answer, apply as applyHarness } from '../harness/metrics.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'
import { almanacClubs, official } from '../../../specs/adapters/draft.ts'

const RULE = { cover: 0.04, gap: 0.12, back: 4.5, backSpan: 1.5, holding: 0.5, temper: 0.5, boldSpan: 4, matchup: 0.5, reading: 0.25, preferred: 0.01 } as const
const CONTINENTAL: Competition = FIRST_CUP + 4
const LINE_CLASS = [0, 0, 1, 1, 2, 2]
const GKZ = WM151.zones
const DEF = new Set<Slot>(['LDF', 'CDF', 'RDF', 'LIB'])
const DM = new Set<Slot>(['LDM', 'CDM', 'RDM'])
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected: ${r.ok ? '' : JSON.stringify(r.rejection)}`)
  return r.events
}

// ---------- WM-255's reference ----------

/** WM-255: defenders (the libero included) plus half the DM slots, less 4.5, over 1.5, held within −1…1. */
function refShape(formation: FormationId): number {
  let n = 0
  for (const slot of WM18.formations[formation]) {
    if (DEF.has(slot)) n += 1
    else if (DM.has(slot)) n += RULE.holding
  }
  return clamp((n - RULE.back) / RULE.backSpan, -1, 1)
}

/** WM-255: the manager's tempo, pressing and line height, each less 3, over 4, held within −1…1; 0 with no manager. */
function refBold(style: Tactics | null | undefined): number {
  if (!style) return 0
  return clamp(((style.tempo - 3) + (style.pressing - 3) + (style.lineHeight - 3)) / RULE.boldSpan, -1, 1)
}

/** WM-255's cover term: 0.04 × gap × shape × temper, gap over 0.12 held within −1…1. */
function refCoverTerm(gap: number, formation: FormationId, style: Tactics | null | undefined): number {
  const g = clamp(gap / RULE.gap, -1, 1)
  const temper = 1 - RULE.temper * Math.sign(gap) * refBold(style)
  return RULE.cover * g * refShape(formation) * temper
}

/** WM-255's matchup weight: 0.5 × (1 + 0.25 × z_R). */
const refMatchupWeight = (reading: number): number => RULE.matchup * (1 + RULE.reading * reading)

/** WM-232's two lean gains between `own` and `opp` at kick-off, with no live factor. */
function refLeanGains(d: Derived, means: ChainMeans, own: Lineup, opp: Lineup): { own: number; opp: number } {
  const values = (l: Lineup) => {
    const slots = WM18.formations[l.formation] as readonly Slot[]
    const on: number[] = [], off: number[] = []
    slots.forEach((slot, i) => {
      const id = l.starters[i], k = LINE_CLASS[slotLine(slot) || 1]
      on[i] = slot === 'GK' ? 0 : Math.log(C.ballValue(d, id, slot) / means.ball[k])
      off[i] = Math.log(C.markValue(d, id, slot) / (slot === 'GK' ? means.keeper : means.mark[k]))
    })
    return { on, off, cv: C.coverOf(slots.map(() => true), slots) }
  }
  const [A, B] = [values(own), values(opp)]
  const avg = (v: number[], ix: number[]) => { let t = 0; for (const i of ix) t += v[i]; return t / ix.length }
  const gain = (S: typeof A, O: typeof B) => {
    const E = new Float64Array(GKZ), adv = new Float64Array(GKZ)
    for (let z = 0; z < GKZ; z++) {
      const fz = C.FACE[z]
      adv[z] = avg(S.on, S.cv.cover[z]) - WM151.cover * S.cv.steps[z] - avg(O.off, O.cv.cover[fz]) + WM151.cover * O.cv.steps[fz]
      E[z] = Math.exp(WM154.lean * adv[z])
    }
    return C.leanGain(E, adv)
  }
  return { own: gain(A, B), opp: gain(B, A) }
}

/** WM-254's familiarity weight in WM-228's choice: 2 × 0.006 × fam / 255. */
function refFamiliarityWeight(world: World, clubId: ClubId, formation: FormationId): number {
  const fam = Math.max(WM254.least, world.clubs[clubId].familiarity?.[formation] ?? WM254.least)
  return WM254.choice * (WM254.term * fam / WM254.max)
}

/** WM-255's choice for `clubId` against `oppId`, from the rule's text. */
export function refChoice(world: World, d: Derived, clubId: ClubId, oppId: ClubId, means: LeagueMeans, competition: Competition, managers: Managers): Lineup {
  const m = managers(clubId), om = managers(oppId)
  const known = knownFormations(m)
  const ownLineups = formationLineups(world, d, clubId, { rotation: true, competition, manager: m }).filter((l) => known.includes(l.formation))
  assert.ok(ownLineups.length > 0, `club ${clubId}: no formation lineup to choose from`)
  const oppAuto = autoLineup(world, d, oppId, means, { rotation: true, competition, manager: om })
  const ownAuto = autoLineup(world, d, clubId, means, { rotation: true, competition, manager: m })
  const sOf = (l: Lineup) => clubStrength(teamPhases(world, d, l), means)
  const oppS = sOf(oppAuto), ownS = ownLineups.map(sOf)
  const gap = oppS - Math.max(...ownS)
  const chainMeans = C.chainMeans(d, [ownAuto, oppAuto])
  const style = m?.style ?? null, reading = m?.reading ?? 0
  let best = ownLineups[0], bestScore = -Infinity
  for (let i = 0; i < ownLineups.length; i++) {
    const l = ownLineups[i]
    const { own, opp } = refLeanGains(d, chainMeans, l, oppAuto)
    const score = ownS[i] + refFamiliarityWeight(world, clubId, l.formation)
      + refCoverTerm(gap, l.formation, style)
      + refMatchupWeight(reading) * (own - opp)
      + (m && l.formation === m.formations[0] ? RULE.preferred : 0)
    if (score > bestScore) { best = l; bestScore = score }
  }
  return best
}

/** WM-131, WM-17: a cup's strength means are the mean of the WM-17 means of its divisions; a league match's its division's. */
function strengthMeansFor(world: World, competition: Competition): LeagueMeans {
  if (competition < FIRST_CUP) {
    const m = world.seasonState.divisions[competition].leagueMeans
    assert.ok(m, `division ${competition} has no strength means`)
    return m
  }
  const divs = competition < CONTINENTAL ? leagueDivisions(world, competition - FIRST_CUP) : world.leagues.map((_, l) => leagueDivisions(world, l)[0])
  const lm = divs.map((v) => {
    const m = world.seasonState.divisions[v].leagueMeans
    assert.ok(m, `division ${v} has no strength means`)
    return m
  })
  return { offence: lm.reduce((t, m) => t + m.offence, 0) / lm.length, resistance: lm.reduce((t, m) => t + m.resistance, 0) / lm.length }
}

// ---------- playing the fixtures ----------

/** the AI clubs' bids for the user's clones, turned down; other decisions wait for the harness. */
function declineBids(s: Session): void {
  for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok(s, { type: 'walk-away', negotiationId: d.negotiationId })
}

/** Plays on, the harness answering its decisions, until the phase is matchday `md`. */
function toMatchday(s: Session, md: number): void {
  while (!(s.world.phase.kind === 'matchday' && s.world.phase.next === md)) {
    declineBids(s)
    const step = nextStep(s, 'season-end')
    if ('stop' in step) applyHarness(s, answer(s))
    else applyHarness(s, step)
  }
}

/** The next step of the career once the user's open decisions of the day are answered as toMatchday answers them. */
function stepOn(s: Session): Command {
  for (;;) {
    declineBids(s)
    const step = nextStep(s, 'season-end')
    if (!('stop' in step)) return step
    applyHarness(s, answer(s))
  }
}

const sameStarters = (a: Lineup, b: Lineup): boolean => a.starters.length === b.starters.length && a.starters.every((id, i) => id === b.starters[i])
const differsFrom = (a: Lineup, b: Lineup): boolean => a.formation !== b.formation || !sameStarters(a, b)

interface Seen { md: number; competition: Competition; club: ClubId; opp: ClubId; played: Lineup; ref: Lineup; auto: Lineup; manager: ManagerTerms | null }

// ---------- COA-028 ----------

export function coa028(): void {
  const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
  // a synthetic career on seed coa-017-1 (the starting budgets of WM-46 leave no AI club fielding a lineup other than WM-228's on
  // coa-017); the board keeps the user (boardKeepsUser), so the sacking that moved it to coa-028-3 no longer ends the walk
  const created = createCareer(pack, { seed: 'coa-017-1', userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in created), `createCareer: ${'error' in created ? created.error : ''}`)
  const s = created as Session
  ok(s, { type: 'auto-complete-draft' })
  // to matchday 1 as the harness plays it; then the user's seat is not under the AI rule (WM-114 off)
  s.harness = { userAi: true }
  toMatchday(s, 1)
  const seen: Seen[] = []
  const targets = new Set([1, 5, 12])
  s.harness = {
    observer: (m: MatchState) => {
      const ctx = m.ctx
      if (ctx.competition >= FIRST_CUP || !targets.has(ctx.fixture.matchday)) return
      const w = ctx.world, d = ctx.derived, managers = managersOf(w, pack)
      const means = strengthMeansFor(w, ctx.competition)
      for (const [side, club, opp] of [[ctx.home, ctx.fixture.homeId, ctx.fixture.awayId], [ctx.away, ctx.fixture.awayId, ctx.fixture.homeId]] as const) {
        if (club === w.userClubId) continue
        seen.push({
          md: ctx.fixture.matchday, competition: ctx.competition, club, opp, played: side.lineup,
          ref: refChoice(w, d, club, opp, means, ctx.competition, managers),
          auto: autoLineup(w, d, club, means, { rotation: true, competition: ctx.competition, manager: managers(club) }),
          manager: managers(club),
        })
      }
    },
  }
  let md1World: World | null = null
  for (const md of [1, 5, 12]) {
    toMatchday(s, md)
    if (md === 1) md1World = structuredClone(s.world)
    const step = nextStep(s, 'season-end')
    assert.ok(!('stop' in step) && step.type === 'play-matchday', `matchday ${md}: expected play-matchday`)
    applyHarness(s, step)
  }
  assert.ok(seen.length > 0, 'the observer saw AI clubs at matchdays 1, 5 and 12')
  for (const r of seen) {
    assert.equal(r.played.formation, r.ref.formation, `matchday ${r.md} club ${r.club}: kicked off in ${r.played.formation}, WM-255 gives ${r.ref.formation} (WM-228 gives ${r.auto.formation})`)
    assert.deepEqual(r.played.starters, r.ref.starters, `matchday ${r.md} club ${r.club}: WM-255's starters`)
    if (r.manager && r.manager.formations.length === 1) assert.equal(r.played.formation, r.manager.formations[0], `matchday ${r.md} club ${r.club}: one-formation manager fields ${r.manager.formations[0]}`)
  }
  assert.ok(seen.some((r) => differsFrom(r.played, r.auto)), "no AI club fielded a lineup other than WM-228's")
  const byClub = new Map<ClubId, Set<FormationId>>()
  for (const r of seen) {
    const set = byClub.get(r.club) ?? new Set<FormationId>()
    set.add(r.played.formation)
    byClub.set(r.club, set)
  }
  assert.ok([...byClub.values()].some((set) => set.size >= 2), 'no AI club fielded two formations over matchdays 1, 5 and 12')
  // with the user's stored lineup put in another formation no AI club's lineup changes
  assert.ok(md1World, 'the world at matchday 1')
  const sessionOf = (w: World): Session => { const copy = structuredClone(w); return { pack, world: copy, derived: buildDerived(copy), journal: [], version: 0 } }
  const a = sessionOf(md1World), b = sessionOf(md1World)
  const user = b.world.userClubId!
  const held = b.world.clubs[user].lineup
  assert.ok(held, 'the user holds a stored lineup')
  const other = FORMATION_IDS.find((f) => f !== held.formation)!
  b.world.clubs[user].lineup = { ...held, formation: other }
  const playA = matchdayLineups(a).play, playB = matchdayLineups(b).play
  for (const k of Object.keys(a.world.clubs).map(Number) as ClubId[]) {
    if (k === user) continue
    assert.deepEqual(playA[k], playB[k], `club ${k}: the user's stored lineup formation changed its AI lineup`)
  }
}

// ---------- COA-029 ----------

export async function coa029(): Promise<void> {
  const opponent = await import(new URL('../src/opponent.ts', import.meta.url).href) as {
    coverTerm: (gap: number, formation: FormationId, style: Tactics | null) => number
    shapeOf: (formation: FormationId) => number
    matchupWeight: (reading: number) => number
  }
  const { coverTerm, shapeOf, matchupWeight } = opponent
  const constants = await import(new URL('../src/constants.ts', import.meta.url).href) as Record<string, unknown>
  const WM255 = constants.WM255 as typeof RULE | undefined
  assert.ok(WM255, 'WM255 is exported from constants.ts')
  assert.deepEqual(WM255, { cover: 0.04, gap: 0.12, back: 4.5, backSpan: 1.5, holding: 0.5, temper: 0.5, boldSpan: 4, matchup: 0.5, reading: 0.25, preferred: 0.01 })
  const near = (got: number, want: number, what: string) => assert.ok(Math.abs(got - want) < 1e-12, `${what}: ${got} against ${want}`)
  near(shapeOf('3-4-3'), -1, 'shape of 3-4-3')
  near(shapeOf('4-4-2'), -1 / 3, 'shape of 4-4-2')
  near(shapeOf('4-2-3-1'), 1 / 3, 'shape of 4-2-3-1')
  near(shapeOf('5-3-2'), 1 / 3, 'shape of 5-3-2')
  for (const f of FORMATION_IDS) near(shapeOf(f), refShape(f), `shape of ${f}`)
  const style = (v: Tactics['tempo']): Tactics => ({ tempo: v, width: 3, pressing: v, lineHeight: v, passingStyle: 3, mentality: 3 })
  const cautious = style(1), neutral = style(3), bold = style(5)
  const gaps = [-0.2, -0.12, -0.06, 0, 0.06, 0.12, 0.2]
  for (const f of FORMATION_IDS) {
    const sh = shapeOf(f)
    for (const st of [cautious, neutral, bold]) {
      near(coverTerm(0, f, st), 0, `coverTerm(0, ${f})`)
      const terms = gaps.map((g) => coverTerm(g, f, st))
      for (let i = 1; i < gaps.length; i++) {
        if (sh > 0) assert.ok(terms[i] >= terms[i - 1] - 1e-12, `coverTerm(${f}) falls as gap rises: ${terms[i - 1]} then ${terms[i]}`)
        if (sh < 0) assert.ok(terms[i] <= terms[i - 1] + 1e-12, `coverTerm(${f}) rises as gap rises: ${terms[i - 1]} then ${terms[i]}`)
      }
    }
    if (sh === 0) continue
    for (const g of [0.12, 0.2]) {
      const n = coverTerm(g, f, neutral)
      near(coverTerm(g, f, bold), 0.5 * n, `bold cover at gap ${g}, ${f}`)
      near(coverTerm(g, f, cautious), 1.5 * n, `cautious cover at gap ${g}, ${f}`)
      near(coverTerm(g, f, bold), coverTerm(0.12, f, bold), `gap held at 1 for ${f}`)
    }
    for (const g of [-0.12, -0.2]) {
      const n = coverTerm(g, f, neutral)
      near(coverTerm(g, f, bold), 1.5 * n, `bold cover at gap ${g}, ${f}`)
      near(coverTerm(g, f, cautious), 0.5 * n, `cautious cover at gap ${g}, ${f}`)
      near(coverTerm(g, f, bold), coverTerm(-0.12, f, bold), `gap held at −1 for ${f}`)
    }
  }
  near(matchupWeight(-2), 0.25, 'matchup weight at z −2')
  near(matchupWeight(0), 0.5, 'matchup weight at z 0')
  near(matchupWeight(2), 0.75, 'matchup weight at z 2')
}

// ---------- COA-030 ----------

export function coa030(): void {
  const pack = official()
  const shape = careerWorld(pack, 'coa')
  const heritage = (k: ClubId) => pack.clubById.get(k)!.heritage
  const user = [...shape.leagues[0].clubIds].sort((a, b) => heritage(b) - heritage(a) || a - b)[0]
  const created = createCareer(pack, { seed: 'coa', league: 0, userClubId: user, clubs: almanacClubs(), ...testUser(pack) })
  assert.ok(!('error' in created), `createCareer: ${'error' in created ? created.error : ''}`)
  const s = created as Session
  ok(s, { type: 'auto-complete-draft' })
  s.harness = { userAi: true }
  toMatchday(s, 2)
  // the first cup date: the cup matches of matchday 2
  const cupSeen: Seen[] = []
  s.harness = {
    userAi: true,
    observer: (m: MatchState) => {
      const ctx = m.ctx
      if (ctx.competition < FIRST_CUP) return
      const w = ctx.world, d = ctx.derived, managers = managersOf(w, pack)
      const means = strengthMeansFor(w, ctx.competition)
      for (const [side, club, opp] of [[ctx.home, ctx.fixture.homeId, ctx.fixture.awayId], [ctx.away, ctx.fixture.awayId, ctx.fixture.homeId]] as const) {
        if (club === w.userClubId) continue
        cupSeen.push({
          md: ctx.fixture.matchday, competition: ctx.competition, club, opp, played: side.lineup,
          ref: refChoice(w, d, club, opp, means, ctx.competition, managers),
          auto: autoLineup(w, d, club, means, { rotation: true, competition: ctx.competition, manager: managers(club) }),
          manager: managers(club),
        })
      }
    },
  }
  const cupStep = stepOn(s)
  assert.ok(cupStep.type === 'play-matchday', 'matchday 2: expected play-matchday')
  applyHarness(s, cupStep)
  assert.ok(cupSeen.length > 0, 'the observer saw AI clubs on the first cup date')
  for (const r of cupSeen) {
    assert.equal(r.played.formation, r.ref.formation, `cup ${r.competition} club ${r.club}: kicked off in ${r.played.formation}, WM-255 gives ${r.ref.formation} (WM-228 gives ${r.auto.formation})`)
    assert.deepEqual(r.played.starters, r.ref.starters, `cup ${r.competition} club ${r.club}: WM-255's starters`)
  }
  // the probable-lineup query of each AI club of the user's division before the next league matchday
  assert.ok(s.world.phase.kind === 'matchday' && s.world.phase.next === 3, 'the career stands before league matchday 3')
  const leagueStep = stepOn(s)   // the bids of matchday 2's end answered before the queries, so that nothing holds the kick-off
  assert.ok(leagueStep.type === 'play-matchday', 'matchday 3: expected play-matchday')
  const division = s.world.divisions.findIndex((v) => v.clubIds.includes(s.world.userClubId!))
  const ai = [...s.world.divisions[division].clubIds].filter((k) => k !== s.world.userClubId).sort((a, b) => a - b)
  const queries = new Map<ClubId, { formation: FormationId; starters: number[] }>()
  for (const k of ai) {
    const before = [worldHash(s.world), s.version, s.journal.length]
    const view = runQuery(s, { type: 'probable-lineup', clubId: k })
    assert.deepEqual([worldHash(s.world), s.version, s.journal.length], before, `probable-lineup of club ${k} changed the session`)
    assert.equal(view.kind, 'probable-lineup', `club ${k}: ${JSON.stringify(view)}`)
    if (view.kind !== 'probable-lineup') return
    assert.ok(view.formation, `club ${k}: no formation`)
    assert.equal(view.starters.length, 11, `club ${k}: ${view.starters.length} starters`)
    queries.set(k, { formation: view.formation, starters: view.starters.map((x) => x.cloneId) })
  }
  const leagueSeen: Seen[] = []
  s.harness = {
    userAi: true,
    observer: (m: MatchState) => {
      const ctx = m.ctx
      if (ctx.competition >= FIRST_CUP || ctx.fixture.matchday !== 3) return
      const w = ctx.world, d = ctx.derived, managers = managersOf(w, pack)
      const means = strengthMeansFor(w, ctx.competition)
      for (const [side, club, opp] of [[ctx.home, ctx.fixture.homeId, ctx.fixture.awayId], [ctx.away, ctx.fixture.awayId, ctx.fixture.homeId]] as const) {
        if (club === w.userClubId || !ai.includes(club)) continue
        leagueSeen.push({
          md: 3, competition: ctx.competition, club, opp, played: side.lineup,
          ref: refChoice(w, d, club, opp, means, ctx.competition, managers),
          auto: autoLineup(w, d, club, means, { rotation: true, competition: ctx.competition, manager: managers(club) }),
          manager: managers(club),
        })
      }
    },
  }
  applyHarness(s, leagueStep)
  for (const k of ai) {
    const r = leagueSeen.find((x) => x.club === k)
    assert.ok(r, `club ${k} played on matchday 3`)
    const q = queries.get(k)!
    assert.equal(q.formation, r.played.formation, `probable-lineup of club ${k}: formation ${q.formation}, kick-off ${r.played.formation}`)
    assert.deepEqual(q.starters, [...r.played.starters], `probable-lineup of club ${k}: starters`)
    assert.equal(r.played.formation, r.ref.formation, `matchday 3 club ${k}: kicked off in ${r.played.formation}, WM-255 gives ${r.ref.formation} (WM-228 gives ${r.auto.formation})`)
    assert.deepEqual(r.played.starters, r.ref.starters, `matchday 3 club ${k}: WM-255's starters`)
  }
}
