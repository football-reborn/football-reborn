import assert from 'node:assert/strict'
import { after, test } from 'node:test'

import { playCareer } from '../harness/long.ts'
import { clonesOfClub, setClubIndexCheck } from '../src/club-index.ts'
import { buildPackIndex, type CloneId, type ClubId, type Session } from '../src/index.ts'
import { syntheticRuntimePack } from './synthetic-pack.ts'

const pack = buildPackIndex(syntheticRuntimePack(), 'synthetic')
after(() => setClubIndexCheck(false))

const clubsOf = (s: Session) => Object.keys(s.world.clubs).map(Number) as ClubId[]
const scan = (s: Session, k: ClubId) => Object.values(s.world.clones).filter((c) => c.clubId === k)

test('the club index equals a full scan at every read of two seasons with transfers and retirements', () => {
  setClubIndexCheck(true)   // every read during the career throws when the index differs from a scan
  const seen: { clubs: Map<CloneId, ClubId | null>; retired: number }[] = []
  let last: Session | null = null
  playCareer(pack, 'g101-index', 2, 0, (s) => {
    for (const k of clubsOf(s)) assert.deepEqual(clonesOfClub(s.world, k), scan(s, k), `club ${k} at season ${s.world.season}`)
    seen.push({ clubs: new Map(Object.values(s.world.clones).map((c) => [c.id, c.clubId])), retired: Object.keys(s.world.history.retired).length })
    last = s
  })
  assert.equal(seen.length, 2)
  const [one, two] = seen
  const moved = [...one.clubs].filter(([id, k]) => two.clubs.has(id) && two.clubs.get(id) !== k).length
  assert.ok(moved > 0, 'some clones changed club between the two seasons')
  assert.ok(two.retired > one.retired, 'some clones retired at the rollover')
  assert.ok([...one.clubs.keys()].some((id) => !two.clubs.has(id)), 'some clones left the world')
  const s = last as Session | null
  assert.ok(s)
  for (const k of clubsOf(s)) assert.deepEqual(clonesOfClub(s.world, k), scan(s, k), `club ${k} at the end`)
})

test('a copy of the world has an index of its own, and each list is in ascending clone id', () => {
  setClubIndexCheck(false)
  let s: Session | null = null
  playCareer(pack, 'g101-copy', 1, 0, (x) => { s = x })
  const w = (s as Session | null)!.world, k = clubsOf({ world: w } as Session)[0]
  const before = clonesOfClub(w, k)
  const copy = structuredClone(w)
  const other = clonesOfClub(copy, k)
  assert.notEqual(other[0], before[0], 'the copy lists its own clones')
  assert.deepEqual(other.map((c) => c.id), before.map((c) => c.id))
  assert.deepEqual(before.map((c) => c.id), [...before.map((c) => c.id)].sort((a, b) => a - b))
})
