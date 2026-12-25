// Executes specs/referees.tsv against packages/engine (WM-236): the referee clones of New Career and the referee of each
// match. The rows read the 20-club fixture career on the synthetic pack with referee profiles added, beside the same career on
// the synthetic pack as it is. Expected names and orders are recomputed here from the rule and the keyed streams.
import assert from 'node:assert/strict'

import { answer, apply as applyHarness } from '../../packages/engine/harness/metrics.ts'
import {
  applyCommand, buildDerived, buildPackIndex, cloneFirstName, createCareer, nextStep, stream,
  type CloneName, type Command, type DnaId, type MatchResult, type PackIndex, type RuntimePack, type Session, type World,
} from '../../packages/engine/src/index.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors } from '../../scripts/conformance.ts'

const SEED = 'ref-002'

/** The synthetic pack with 30 people added: 6 hold a referee profile alone; a player's and a coach's person hold one too. */
function refereePack(): { pack: PackIndex; alone: DnaId[]; both: DnaId[] } {
  const base = syntheticRuntimePack()
  const first = Math.max(...base.people.map((p) => p.id)) + 1
  const added = Array.from({ length: 30 }, (_, k) => ({
    id: first + k, knownAs: `Referee ${k}`, dnaCode: `R${String.fromCharCode(65 + Math.floor(k / 26))}${String.fromCharCode(65 + (k % 26))}`,
    firstName: 'Ref', lastName: `Eree${k}`, nationality: 'ITA', birthYear: 1950,
  }))
  const alone = [3, 7, 11, 19, 23, 29].map((k) => (first + k) as DnaId)
  const player = base.players[0].person, coach = base.coaches.find((c) => !base.players.some((p) => p.person === c.person))!.person
  const referees = [...alone.map((p) => p as number), player, coach].map((person, i) => ({ id: 100 + i, person }))
  const pack: RuntimePack = { ...base, people: [...base.people, ...added], referees }
  return { pack: buildPackIndex(pack, 'synthetic-referees'), alone, both: [player as DnaId, coach as DnaId] }
}

function ok(s: Session, cmd: Command) {
  const r = applyCommand(s, cmd)
  assert.ok(r.ok, `${cmd.type} rejected`)
}
function career(pack: PackIndex): Session {
  const s = createCareer(pack, { seed: SEED, userClubId: pack.league.clubIds[0], ...testUser(pack) })
  assert.ok(!('error' in s))
  ok(s, { type: 'auto-complete-draft' })
  return s
}
/** Plays the career on, the user's choices taken by the harness, until matchday `next` is the next to play. */
function playTo(s: Session, next: number): Session {
  s.harness = { userAi: true }
  for (;;) {
    const phase = s.world.phase
    if (phase.kind === 'matchday' && phase.next === next) break
    const step = nextStep(s, 'season-end')
    applyHarness(s, 'stop' in step ? answer(s) : step)
  }
  delete s.harness
  return s
}
const reload = (s: Session): Session => {
  const w = JSON.parse(JSON.stringify(s.world)) as World
  return { pack: s.pack, world: w, derived: buildDerived(w), journal: [], version: 0, exPlayers: s.exPlayers, boardKeepsUser: s.boardKeepsUser }
}

let fx: { pack: PackIndex; alone: DnaId[]; both: DnaId[]; drafted: World; plainDrafted: World; md1: Session; plainMd1: Session } | null = null
function fixture() {
  if (!fx) {
    const { pack, alone, both } = refereePack()
    const plainPack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
    const s = career(pack), p = career(plainPack)
    const drafted = structuredClone(s.world), plainDrafted = structuredClone(p.world)
    fx = { pack, alone, both, drafted, plainDrafted, md1: playTo(s, 2), plainMd1: playTo(p, 2) }
  }
  return fx
}
const md1Results = (w: World): MatchResult[] => w.seasonState.divisions[0].results.filter((r): r is MatchResult => r !== null)
const name = (n: CloneName) => `${n.firstName} ${n.dnaCode}-${n.generation}`

export const rows: RowExecutors = {
  'REF-001'() {
    const { pack, alone, both } = refereePack()
    assert.deepEqual(pack.refereeDnaIds, [...alone].sort((a, b) => a - b))
    for (const p of both) assert.ok(!pack.refereeDnaIds.includes(p), `person ${p} holds another profile`)
  },
  'REF-002'() {
    const { pack, alone, drafted, plainDrafted } = fixture()
    const refs = drafted.referees ?? []
    assert.deepEqual(refs.map((r) => r.dnaId), alone)
    for (const r of refs) {
      const donor = pack.dnaIds[stream(SEED, 'referee-name', r.dnaId).int(0, pack.dnaIds.length - 1)]
      assert.deepEqual(r.name, { firstName: cloneFirstName(pack.personById.get(donor)!.firstName), dnaCode: pack.personById.get(r.dnaId)!.dnaCode, generation: 1 })
    }
    assert.deepEqual(drafted.clones, plainDrafted.clones, 'the referees change no player clone')
    assert.deepEqual(drafted.coaches, plainDrafted.coaches, 'the referees change no coach clone')
    assert.equal(plainDrafted.referees, undefined, 'a pack with no referee gives no referee clone')
  },
  'REF-003'() {
    const { md1, plainMd1 } = fixture()
    const refs = md1.world.referees!
    const results = md1Results(md1.world), plain = md1Results(plainMd1.world)
    assert.equal(results.length, 10)
    const order = Array.from({ length: refs.length }, (_, i) => i)
    stream(SEED, 'referee', md1.world.season, 0).shuffle(order)
    for (const r of results) assert.deepEqual(r.referee, refs[order[r.fixture % refs.length]].name, `fixture ${r.fixture}`)
    const byIndex = [...results].sort((a, b) => a.fixture - b.fixture)
    for (let k = 0; k + 6 <= byIndex.length; k++) assert.equal(new Set(byIndex.slice(k, k + 6).map((r) => name(r.referee!))).size, 6)
    assert.equal(plain.length, 10)
    for (const r of plain) assert.equal('referee' in r, false)
    assert.deepEqual(results.map(({ referee: _, ...rest }) => rest), plain)
  },
  'REF-004'() {
    const { md1 } = fixture()
    assert.equal(md1.world.referees?.length, 6)
    const a = reload(md1)
    assert.deepEqual(a.world.referees, md1.world.referees)
    assert.deepEqual(md1Results(a.world).map((r) => r.referee), md1Results(md1.world).map((r) => r.referee))
    playTo(a, 3)
    const live: Session = { pack: md1.pack, world: structuredClone(md1.world), derived: buildDerived(md1.world), journal: [], version: 0, exPlayers: md1.exPlayers, boardKeepsUser: md1.boardKeepsUser }
    playTo(live, 3)
    assert.deepEqual(a.world.seasonState.divisions[0].results, live.world.seasonState.divisions[0].results)
  },
}
