// Executes specs/clone.tsv against packages/engine (clone creation, names, ageing, visible values). Counts,
// seeds and ages come from each row's `when`; bounds come from constants.ts, named by `expect`; a first
// name is recomputed from the 'clone-name' stream, never read back from the engine.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { toStars } from '../../packages/contract/src/index.ts'
import {
  ATTRS, CATEGORY_OF, VISIBLE_CATEGORIES, WM2, WM3, WM5, WM6, WM7, WM8, WM10, WM190,
  addClone, ageFactor, buildPackIndex, canonicalJson, createCareer, createClone, createWorld, currentAttributes, discardUndrafted, hash128, nameClone,
  expectedGrowth, openSession, projectedValues, runQuery, seedWorld, spareDecline, stream, visibleStars, WISE_CATEGORIES,
  type AgedCategory, type Clone, type CloneCardView, type CloneId, type CloneName, type DnaId, type RuntimePlayer,
} from '../../packages/engine/src/index.ts'
import * as engine from '../../packages/engine/src/index.ts'
import { syntheticRuntimePack, testUser } from '../../packages/engine/test/synthetic-pack.ts'
import type { RowExecutors, SpecRow } from '../../scripts/conformance.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const dnas = syntheticRuntimePack().players
const synthetic = buildPackIndex(syntheticRuntimePack(), 'synthetic')
// The synthetic pack gives every legend the first name Synthetic; here each one is First and its id, so a
// first name names the legend it was drawn from.
const people = syntheticRuntimePack().people
const named = buildPackIndex({ ...syntheticRuntimePack(), people: people.map((p) => ({ ...p, firstName: `First${p.id}` })) }, 'synthetic-named')
// CLN-017: first names of two words, a hyphenated one for every id divisible by 3, and El plus a word for every other id divisible by 5.
const spacedName = (id: number) => (id % 3 === 0 ? `Jean-First${id}` : id % 5 === 0 ? `El First${id} Second` : `First${id} Second`)
const firstWordOf = (id: number) => (id % 3 === 0 ? `Jean-First${id}` : id % 5 === 0 ? `El First${id}` : `First${id}`)
const spaced = buildPackIndex({ ...syntheticRuntimePack(), people: people.map((p) => ({ ...p, firstName: spacedName(p.id) })) }, 'synthetic-spaced')
const NAME: CloneName = { firstName: 'Test', dnaCode: 'TST', generation: 1 }
const AGED = Object.keys(WM5.curves) as AgedCategory[]

// `key=value` pairs of a when cell, separated by `; `.
function when(row: SpecRow): Map<string, string> {
  return new Map(row.when.split('; ').map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]))
}
const need = (m: Map<string, string>, k: string) => {
  const v = m.get(k)
  assert.ok(v !== undefined, `when cell has no ${k}=`)
  return v
}
const ints = (s: string) => s.split(',').map(Number)
const numberAfter = (text: string, label: string) => {
  const m = new RegExp(`${label} ([\\d.]+)`).exec(text)
  assert.ok(m, `expect cell has no "${label} <number>"`)
  return Number(m[1])
}
// n clones over the synthetic DNA in id order, cycled; ids 1…n; born so they are `age` in season 1.
function clones(n: number, seed: string, age = 25): Clone[] {
  return Array.from({ length: n }, (_, i) =>
    createClone(dnas[i % dnas.length], { id: (i + 1) as CloneId, birthSeason: 1 - age, clubId: null, seed, name: NAME }))
}
const plain = { devShift: 0, declineMult: 1, growthYears: 0, declineDelay: 0 }
const close = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-12, `${what}: ${a} vs ${b}`)

export const rows: RowExecutors = {
  'CLN-001'(row) {
    const w = when(row)
    for (const c of clones(Number(need(w, 'clones')), need(w, 'seed'))) {
      const dna = dnas[(c.id - 1) % dnas.length] as unknown as Record<string, number>
      ATTRS.forEach((a, k) => {
        const lo = Math.max(WM3.min, Math.min(WM3.max, Math.round(dna[a] * WM2.min * (1 - WM3.noise))))
        const hi = Math.max(WM3.min, Math.min(WM3.max, Math.round(dna[a] * WM2.max * (1 + WM3.noise))))
        assert.ok(c.potential[k] >= lo && c.potential[k] <= hi, `clone ${c.id} ${a}=${c.potential[k]} outside ${lo}..${hi}`)
      })
    }
  },

  'CLN-002'(row) {
    const w = when(row)
    const [a, b, other] = ints(need(w, 'clone ids'))
    const make = (id: number) => createClone(dnas[0], { id: id as CloneId, birthSeason: -20, clubId: 1 as never, seed: need(w, 'seed'), name: NAME })
    assert.deepEqual(make(a), make(b))
    assert.notDeepEqual(make(other).potential, make(a).potential)
  },

  'CLN-003'(row) {
    const w = when(row)
    const cs = clones(Number(need(w, 'clones')), need(w, 'seed'))
    const mean = cs.reduce((s, c) => s + c.fidelity, 0) / cs.length
    const tolerance = numberAfter(row.expect, 'within')
    assert.ok(Math.abs(mean - (WM2.min + WM2.mode + WM2.max) / 3) <= tolerance, `mean fidelity ${mean}`)
  },

  'CLN-004'(row) {
    const w = when(row)
    const extremes = /Intangible set to (\d+) for odd ids and (\d+) for even ids/.exec(need(w, 'dna'))
    assert.ok(extremes, `unrecognised dna: ${need(w, 'dna')}`)
    const variant = (v: string) => ({ ...dnas[0], ...Object.fromEntries(ATTRS.filter((a) => CATEGORY_OF[a] === 'intangibles').map((a) => [a, Number(v)])) })
    const [odd, even] = [variant(extremes[1]), variant(extremes[2])]
    const cs = Array.from({ length: Number(need(w, 'clones')) }, (_, i) =>
      createClone((i + 1) % 2 ? odd : even, { id: (i + 1) as CloneId, birthSeason: -24, clubId: null, seed: need(w, 'seed'), name: NAME }))
    for (const c of cs) {
      assert.ok(c.realisation >= WM6.min && c.realisation <= WM6.max, `R ${c.realisation}`)
      assert.ok(Math.abs(c.devShift) <= WM7.max, `devShift ${c.devShift}`)
      assert.ok(c.declineMult >= WM8.min && c.declineMult <= WM8.max, `declineMult ${c.declineMult}`)
    }
    assert.ok(row.expect.includes('each clamp reached'))
    for (const [name, values, lo, hi] of [
      ['R', cs.map((c) => c.realisation), WM6.min, WM6.max],
      ['devShift', cs.map((c) => c.devShift), -WM7.max, WM7.max],
      ['declineMult', cs.map((c) => c.declineMult), WM8.min, WM8.max],
    ] as const) {
      assert.ok(values.includes(lo) && values.includes(hi), `${name} reaches neither or one clamp`)
    }
  },

  'CLN-005'(row) {
    const w = when(row)
    for (const age of ints(need(w, 'ages'))) {
      for (const c of clones(Number(need(w, 'clones')), need(w, 'seed'), age)) {
        const current = currentAttributes(c, 1)
        ATTRS.forEach((a, k) => { if (CATEGORY_OF[a] === 'intangibles') assert.equal(current[k], c.potential[k], `${a} at ${age}`) })
      }
    }
  },

  'CLN-006'() {
    for (const cat of AGED) {
      const { f16, plateau: [from, to], decline } = WM5.curves[cat]
      close(ageFactor(cat, 16, plain), f16, `${cat} at 16`)
      close(ageFactor(cat, from, plain), 1, `${cat} at plateau start`)
      close(ageFactor(cat, to, plain), 1, `${cat} at plateau end`)
      close(ageFactor(cat, to + 3, plain), 1 - 3 * decline, `${cat} three years after`)
    }
  },

  'CLN-007'(row) {
    const rising = /rising: age=(\d+), devShift=(-?[\d.]+), growthYears=(-?[\d.]+)/.exec(row.when)
    const declining = /decline: age=(\d+), declineMult=([\d.]+)/.exec(row.when)
    assert.ok(rising && declining, `unrecognised when: ${row.when}`)
    const [age, devShift, growthYears] = rising.slice(1).map(Number)
    let floorBinds = false
    for (const cat of AGED) {
      const { f16, plateau: [from] } = WM5.curves[cat]
      const line = f16 + ((1 - f16) * (age + devShift + growthYears - 16)) / (from - 16)
      if (line < WM5.risingFloor) floorBinds = true
      close(ageFactor(cat, age, { ...plain, devShift, growthYears }), Math.max(WM5.risingFloor, line), `${cat} rising`)
      close(ageFactor(cat, Number(declining[1]), { ...plain, declineMult: Number(declining[2]) }), WM5.declineFloor, `${cat} decline`)
    }
    assert.ok(floorBinds, 'the rising floor binds for no category')
  },

  'CLN-008'(row) {
    const w = when(row)
    for (const age of ints(need(w, 'ages'))) {
      const c = createClone(dnas[0], { id: Number(need(w, 'clone id')) as CloneId, birthSeason: 1 - age, clubId: null, seed: need(w, 'seed'), name: NAME })
      const current = currentAttributes(c, 1)
      ATTRS.forEach((a, k) => {
        const cat = CATEGORY_OF[a]
        if (cat === 'intangibles') return
        const want = Math.max(1, Math.min(255, Math.round(c.potential[k] * c.realisation * ageFactor(cat, age, { devShift: c.devShift, declineMult: c.declineMult, ...c.development }))))
        assert.equal(current[k], want, `${a} at ${age}`)
      })
    }
  },

  'CLN-009'() {
    for (const cat of AGED) {
      for (const d of [-1, 0.5, 1]) {
        for (let age = 16; age <= 26; age++) {
          const shifted = ageFactor(cat, age, { ...plain, devShift: d })
          if (age + d <= WM5.curves[cat].plateau[1]) close(shifted, ageFactor(cat, age + d, plain), `${cat} devShift ${d} age ${age}`)
        }
      }
      for (const m of [0.6, 1.4]) {
        for (let age = 33; age <= 40; age++) {
          const base = ageFactor(cat, age, plain)
          if (base > WM5.declineFloor && 1 - m * (1 - base) > WM5.declineFloor) {
            close(1 - ageFactor(cat, age, { ...plain, declineMult: m }), m * (1 - base), `${cat} declineMult ${m} age ${age}`)
          }
        }
      }
    }
  },

  'CLN-010'(row) {
    const w = when(row)
    for (const c of clones(Number(need(w, 'clones')), need(w, 'seed'), Number(need(w, 'age')))) {
      const current = currentAttributes(c, 1)
      const stars = visibleStars(current)
      assert.deepEqual(Object.keys(stars), [...VISIBLE_CATEGORIES])
      assert.equal('intangibles' in stars, false)
      for (const cat of VISIBLE_CATEGORIES) {
        const values = ATTRS.flatMap((a, k) => (CATEGORY_OF[a] === cat ? [current[k]] : []))
        assert.equal(stars[cat], toStars(values.reduce((s, x) => s + x, 0) / values.length), cat)
      }
    }
  },

  'CLN-011'(row) {
    const w = when(row)
    for (const age of ints(need(w, 'ages'))) {
      for (const cat of VISIBLE_CATEGORIES) {
        const expected = age <= WM10.youthMaxAge ? 1 / ageFactor(cat, age, plain) : 1
        close(expectedGrowth(cat, age), expected, `${cat} at ${age}`)
      }
    }
    assert.ok(!('projection' in engine), 'the engine exports no projection')
    const src = path.join(ROOT, 'packages/engine/src')
    for (const f of fs.readdirSync(src, { recursive: true }).map(String).filter((f) => f.endsWith('.ts'))) {
      assert.doesNotMatch(fs.readFileSync(path.join(src, f), 'utf8'), /stream\([^)]*'projection'/, `${f} draws a projection stream`)
    }
  },

  'CLN-012'(row) {
    const w = when(row)
    const seed = need(w, 'seed')
    for (const age of ints(need(w, 'ages'))) {
      for (const c of clones(Number(need(w, 'clones')), seed, age)) {
        const current = currentAttributes(c, 1)
        const projected = projectedValues(current, age)
        ATTRS.forEach((a, k) => {
          const cat = CATEGORY_OF[a]
          const g = age <= WM10.youthMaxAge && cat !== 'intangibles' ? 1 / ageFactor(cat as AgedCategory, age, plain) : 1
          close(projected[k], Math.min(255, current[k] * g), `clone ${c.id} ${a} at ${age}`)
        })
        if (age > WM10.youthMaxAge) assert.deepEqual([...projected], [...current], `clone ${c.id} at ${age}`)
      }
    }
  },

  'CLN-013'(row) {
    const w = when(row)
    const dna = dnas[0]
    const before = structuredClone(dna) as RuntimePlayer
    const [from, to] = need(w, 'clone ids').split('..').map(Number)
    for (let id = from; id <= to; id++) createClone(dna, { id: id as CloneId, birthSeason: 1, clubId: null, seed: need(w, 'seed'), name: NAME })
    assert.deepEqual(dna, before)
  },

  'CLN-014'() {
    for (const cat of AGED) {
      const to = WM5.curves[cat].plateau[1]
      for (const g of [-3, 1, 2]) {
        for (let age = 14; age <= 26; age++) {
          const f = ageFactor(cat, age, { ...plain, growthYears: g })
          assert.ok(f <= 1, `${cat} growth ${g} age ${age}: ${f}`)
          if (age + g <= to && age <= to) close(f, ageFactor(cat, age + g, plain), `${cat} growth ${g} age ${age}`)
        }
      }
      for (const d of [1, 2]) {
        for (let age = 30; age <= 40; age++) close(ageFactor(cat, age, { ...plain, declineDelay: d }), age - d > to ? ageFactor(cat, age - d, plain) : 1, `${cat} delay ${d} age ${age}`)
      }
    }
  },

  'CLN-015'(row) {
    const w = when(row)
    const c = createClone(dnas[0], { id: Number(need(w, 'clone id')) as CloneId, birthSeason: -22, clubId: null, seed: need(w, 'seed'), name: NAME })
    const want = new Map(row.expect.split('; ').map((p) => [p.slice(0, p.indexOf('=')), Number(p.slice(p.indexOf('=') + 1))]))
    assert.equal(c.condition, want.get('condition'))
    assert.deepEqual(Object.keys(c.development).sort(), ['declineDelay', 'e30', 'growthYears', 'spared'], 'development holds the two offsets, E30 and the spared years')
    for (const k of ['growthYears', 'declineDelay', 'e30'] as const) assert.equal(c.development[k], want.get(k), k)
    assert.deepEqual(c.development.spared, { technical: want.get('spared'), mental: want.get('spared'), tactical: want.get('spared') })
    for (const [k, record] of [['seasonStats', c.seasonStats], ['careerStats', c.careerStats], ['lastSeason', c.lastSeason]] as const) {
      for (const [field, v] of Object.entries(record)) assert.equal(v, want.get(k), `${k}.${field}`)
    }
    assert.equal(c.injuredFor, want.get('injuredFor'))
  },

  'CLN-016'(row) {
    const w = when(row)
    const n = Number(need(w, 'clones'))
    const ks = ints(need(w, 'matchdays played k').split(' ')[0])
    for (const age of ints(need(w, 'ages'))) {
      for (const c of clones(n, need(w, 'seed'), age)) {
        c.development.growthYears = ((c.id % 5) - 2) * 0.4
        c.development.declineDelay = (c.id % 3) * 0.5
        const shift = { devShift: c.devShift, declineMult: c.declineMult, ...c.development }
        for (const k of ks) {
          const at = currentAttributes(c, 1 + k / 38)
          ATTRS.forEach((a, i) => {
            const cat = CATEGORY_OF[a]
            const want = cat === 'intangibles' ? c.potential[i]
              : Math.max(1, Math.min(255, Math.round(c.potential[i] * c.realisation * ageFactor(cat as AgedCategory, age + k / 38, shift))))
            assert.equal(at[i], want, `clone ${c.id} age ${age} k ${k} ${a}`)
          })
        }
        assert.deepEqual(currentAttributes(c, 1 + 38 / 38), currentAttributes(c, 2), `clone ${c.id} age ${age}: k = 38 is the next season`)
      }
    }
  },

  'CLN-017'(row) {
    const w = when(row)
    assert.ok(need(w, 'pack').includes('Jean-First'), `unrecognised pack: ${need(w, 'pack')}`)
    const seed = need(w, 'seed')
    const build = () => seedWorld(spaced, { seed, userClubId: spaced.league.clubIds[0] })
    const [a, b] = [build(), build()]
    const ids = spaced.dnaIds
    let hyphenated = 0
    let el = 0
    assert.ok(Object.keys(a.clones).length > 0)
    for (const c of Object.values(a.clones)) {
      const donor = ids[stream(seed, 'clone-name', c.id).int(0, ids.length - 1)]
      if (donor % 3 === 0) hyphenated++
      else if (donor % 5 === 0) el++
      assert.deepEqual(c.name, { firstName: firstWordOf(donor), dnaCode: spaced.personById.get(c.dnaId)!.dnaCode, generation: 1 }, `clone ${c.id}`)
      assert.deepEqual(b.clones[c.id].name, c.name, `clone ${c.id} in the second world`)
    }
    assert.ok(hyphenated > 0 && hyphenated < Object.keys(a.clones).length, `${hyphenated} hyphenated first names`)
    assert.ok(el > 0, `${el} El first names`)
  },

  'CLN-018'(row) {
    const w = when(row)
    const range = /^(\d+)\.\.(\d+)/.exec(need(w, 'clone ids'))
    assert.ok(range, `unrecognised clone ids: ${need(w, 'clone ids')}`)
    const world = seedWorld(named, { seed: need(w, 'seed'), userClubId: named.league.clubIds[0] })
    const ids = named.dnaIds
    const drawn = new Set<string>()
    let own = 0
    for (let i = Number(range[1]); i <= Number(range[2]); i++) {
      const dna = named.dnaById.get(ids[(i - 1) % ids.length])!
      const { firstName } = nameClone(world, named, dna, i as CloneId)
      drawn.add(firstName)
      if (firstName === named.personById.get(dna.person as DnaId)!.firstName) own++
    }
    const missing = ids.filter((id) => !drawn.has(`First${id}`))
    assert.deepEqual(missing, [], `${missing.length} legends never drawn`)
    assert.ok(own > 0, 'no clone took the first name of its own legend')
  },

  'CLN-019'(row) {
    const w = when(row)
    assert.ok(need(w, 'discard').includes('discarded undrafted'), `unrecognised discard: ${need(w, 'discard')}`)
    const s = openSession(synthetic, seedWorld(synthetic, { seed: need(w, 'seed'), userClubId: synthetic.league.clubIds[0] }))
    const world = s.world
    const living = new Set(Object.values(world.clones).map((c) => c.dnaId))
    const [first, second] = synthetic.dnaIds.filter((id) => !living.has(id)).map((id) => synthetic.dnaById.get(id)!)
    assert.deepEqual([1, 2, 3].map(() => addClone(world, synthetic, first, 20).name.generation), [1, 2, 3])
    assert.equal(world.bank.generations[first.person as DnaId], 3)
    const prospect = addClone(world, synthetic, second, 14)
    world.phase = { kind: 'season-end', stage: { name: 'youth-draft', draft: { order: [], round: 0, pick: 0, prospects: [prospect.id] } } }
    discardUndrafted(s)
    assert.equal(world.clones[prospect.id], undefined, 'the prospect left the world')
    assert.equal(world.bank.generations[second.person as DnaId], 1)
    assert.equal(addClone(world, synthetic, second, 14).name.generation, 2)
  },

  'CLN-021'(row) {
    const w = when(row)
    const offset = Number(/\+ (\d+)/.exec(need(w, 'pack'))?.[1])
    assert.ok(offset > 0, `unrecognised pack: ${need(w, 'pack')}`)
    const seed = need(w, 'seed')
    const raw = syntheticRuntimePack({ personOffset: offset })
    const shifted = buildPackIndex({ ...raw, people: raw.people.map((p) => ({ ...p, firstName: `First${p.id}` })) }, 'synthetic-offset')
    const world = createWorld(shifted, { seed, userClubId: shifted.league.clubIds[0] })
    const plain = createWorld(synthetic, { seed, userClubId: synthetic.league.clubIds[0] })
    const playerIds = new Set(raw.players.map((p) => p.id))
    const ids = shifted.dnaIds
    const clones = Object.values(world.clones).sort((a, b) => a.id - b.id)
    assert.ok(clones.length > 0)
    for (const c of clones) {
      const dna = shifted.dnaById.get(c.dnaId)
      assert.ok(dna && dna.person === c.dnaId, `clone ${c.id}: dnaId ${c.dnaId} is no player's person`)
      assert.ok(!playerIds.has(c.dnaId), `clone ${c.id}: dnaId ${c.dnaId} is a player id`)
      const donor = ids[stream(seed, 'clone-name', c.id).int(0, ids.length - 1)]
      assert.deepEqual(c.name, { firstName: `First${donor}`, dnaCode: shifted.personById.get(c.dnaId)!.dnaCode, generation: 1 }, `clone ${c.id}`)
    }
    assert.equal(new Set(clones.map((c) => c.dnaId)).size, clones.length, 'a person has two living clones')
    const facts = (cs: Clone[], minus: number) => cs.sort((a, b) => a.id - b.id).map((c) => [c.id, c.fidelity, c.realisation, Array.from(c.potential), c.dnaId - minus])
    assert.deepEqual(facts(clones, offset), facts(Object.values(plain.clones), 0))
  },

  'CLN-022'() {
    const shift = { devShift: 0.5, declineMult: 1.2, growthYears: -1, declineDelay: 1 }
    const cases = [
      ...[-2, 1.5, 2].map((p) => ({ p, s: 0 })), ...[-3, -1.85, 2.65].map((s) => ({ p: 0, s })), { p: 2, s: -3 }, { p: -2, s: 2.65 }, { p: 1.5, s: -1.85 },
    ]
    for (const cat of AGED) {
      const { f16, plateau: [from, to], decline } = WM5.curves[cat]
      for (const { p, s } of cases) {
        for (let age = 14; age <= 45; age += 0.25) {
          const rising = Math.min(1, Math.max(WM5.risingFloor, f16 + ((1 - f16) * (age + shift.devShift + shift.growthYears - p - 16)) / (from - 16)))
          const declining = Math.max(WM5.declineFloor, 1 - decline * shift.declineMult * Math.max(0, age - shift.declineDelay - s - to))
          close(ageFactor(cat, age, { ...shift, primeShift: p, longevityShift: s }), Math.min(rising, declining), `${cat} p ${p} s ${s} age ${age}`)
        }
      }
      const step = Math.abs(ageFactor(cat, 27.05, { ...plain, longevityShift: -3 }) - ageFactor(cat, 27, { ...plain, longevityShift: -3 }))
      assert.ok(step < 0.01, `${cat} moves by ${step} between 27.00 and 27.05 at s = -3`)
    }
  },

  'CLN-023'(row) {
    const w = when(row)
    const lists = (k: string) => ints(need(w, k).split(' ')[0])
    const want = (label: string) => {
      const m = new RegExp(`${label} = ([-\\d., ]+?)(;| and|$)`).exec(row.expect)
      assert.ok(m, `expect cell has no "${label} = …"`)
      return m[1].split(', ').map(Number)
    }
    const birthYear = Number(/birthYear=(\d{4}); primeYear/.exec(row.when)?.[1])
    const make = (dna: RuntimePlayer, birth?: number) =>
      createClone(dna, { id: 1 as CloneId, birthSeason: -24, clubId: null, seed: 'cln-023', name: NAME, ...(birth === undefined ? {} : { birthYear: birth }) })
    lists('primeYear').forEach((year, i) => close(make({ ...dnas[0], primeYear: year }, birthYear).primeShift, want('primeShift')[i], `prime ${year}`))
    for (const [role, label] of [['M', 'longevityShift outfield'], ['P', 'goalkeeper']] as const) {
      lists('careerEnd').forEach((end, i) => close(make({ ...dnas[0], role, careerEnd: end }, birthYear).longevityShift, want(label)[i], `${role} end ${end}`))
    }
    close(make({ ...dnas[0], careerEnd: 2026, playing: true }, 2000).longevityShift, want('playing')[0], 'playing')
    const bare = { ...dnas[0] } as RuntimePlayer
    delete bare.careerEnd; delete bare.playing
    close(make(bare, birthYear).longevityShift, want('no careerEnd')[0], 'no careerEnd')
    const noBirth = make({ ...dnas[0], primeYear: 2003, careerEnd: 1997 })
    assert.equal(noBirth.primeShift, 0); assert.equal(noBirth.longevityShift, 0)
    const world = createWorld(synthetic, { seed: 'cln-023', userClubId: synthetic.league.clubIds[0] })
    for (const c of Object.values(world.clones)) {
      const dna = synthetic.dnaById.get(c.dnaId)!, born = synthetic.personById.get(c.dnaId)!.birthYear
      close(c.primeShift, Math.min(2, Math.max(-2, 0.5 * (dna.primeYear - born - 26))), `clone ${c.id} primeShift`)
    }
  },

  'CLN-024'(row) {
    const w = when(row), age = Number(need(w, 'age'))
    for (const spared of need(w, 'spared').split(',').map(Number)) {
      for (const c of clones(Number(need(w, 'clones')), need(w, 'seed'), age)) {
        c.development.spared = { technical: spared, mental: spared, tactical: spared }
        const current = currentAttributes(c, 1)
        const shift = { devShift: c.devShift, declineMult: c.declineMult, ...c.development, primeShift: c.primeShift, longevityShift: c.longevityShift }
        ATTRS.forEach((a, k) => {
          const cat = CATEGORY_OF[a]
          if (cat === 'intangibles') return
          const isWise = (WM190.attrs as readonly string[]).includes(a)
          const f = isWise ? ageFactor(cat, age, { ...shift, declineDelay: c.development.declineDelay + spared }) : ageFactor(cat, age, shift)
          close(ageFactor(cat, age, shift, isWise ? spared : 0), f, `${a} spared ${spared}`)
          assert.equal(current[k], Math.max(1, Math.min(255, Math.round(c.potential[k] * c.realisation * f))), `${a} spared ${spared} clone ${c.id}`)
        })
      }
    }
    assert.deepEqual([...WM190.attrs].sort(), ['anticipation', 'composure', 'decisions', 'longPassing', 'positioning', 'shortPassing', 'vision'])
  },

  'CLN-026'(row) {
    const w = when(row), age = Number(need(w, 'age')), seasons = Number(need(w, 'seasons'))
    const wiseCats = [...new Set(WM190.attrs.map((a) => CATEGORY_OF[a]))].sort()
    assert.deepEqual(wiseCats, [...WISE_CATEGORIES].sort())
    const years = (cat: AgedCategory, at: number, later: number) => Math.max(0, at - later - WM5.curves[cat].plateau[1])
    for (const e30 of ints(need(w, 'e30'))) {
      for (const longevity of ints(need(w, 'longevity shift'))) {
        for (const c of clones(Number(need(w, 'clones')), need(w, 'seed'), age)) {
          c.longevityShift = longevity
          c.development.e30 = e30
          for (let k = 0; k < seasons * 38; k++) spareDecline(c.development, age + k / 38, age + (k + 1) / 38, c.development.declineDelay + longevity)
          const cut = 1 - Math.max(0, 1 - e30 / WM190.stop), shift = { devShift: c.devShift, declineMult: c.declineMult, growthYears: 0, declineDelay: 0, primeShift: c.primeShift, longevityShift: longevity }
          for (const cat of WISE_CATEGORIES) {
            const want = cut * (years(cat, age + seasons, longevity) - years(cat, age, longevity))
            assert.ok(Math.abs(c.development.spared[cat] - want) < 1e-9, `${cat} e30 ${e30} shift ${longevity}: ${c.development.spared[cat]} vs ${want}`)
            if (e30 >= WM190.stop) assert.ok(Math.abs(ageFactor(cat, age + seasons, shift, c.development.spared[cat]) - ageFactor(cat, age, shift)) < 1e-9, `${cat} holds at e30 ${e30}`)
          }
          if (e30 >= WM190.stop && longevity < 0) assert.ok(ageFactor('technical', age, shift) < 1, 'the decline before 30 stays')
        }
      }
    }
  },

  'CLN-025'(row) {
    const w = when(row)
    const fMean = (WM2.min + WM2.mode + WM2.max) / 3
    const z = (x: number, mean: number, sd: number) => (x - fMean * mean) / (fMean * sd)
    const at = (c: Clone, a: string) => c.potential[ATTRS.indexOf(a as typeof ATTRS[number])]
    for (const c of clones(Number(need(w, 'clones')), need(w, 'seed'))) {
      const g = (at(c, 'professionalism') + at(c, 'ambition')) / 2
      close(c.devShift, Math.min(WM7.max, Math.max(-WM7.max, WM7.perZ * z(g, WM6.gMean, WM6.gSd))), `devShift of ${c.id}`)
      const m = 1 - WM8.perZ * z(at(c, 'naturalFitness'), WM8.nfMean, WM8.nfSd) - WM8.profPerZ * z(at(c, 'professionalism'), WM8.profMean, WM8.profSd)
      close(c.declineMult, Math.min(WM8.max, Math.max(WM8.min, m)), `declineMult of ${c.id}`)
    }
  },

  'CLN-027'(row) {
    const w = when(row)
    const codes = need(w, 'dna').match(/[A-Z]{3}(,[A-Z]{3})+/)![0].split(',')
    const nations = buildPackIndex({ ...syntheticRuntimePack(), people: people.map((p, i) => ({ ...p, nationality: codes[i % codes.length] })) }, 'synthetic-nations')
    const s = createCareer(nations, { seed: need(w, 'seed'), userClubId: nations.league.clubIds[0], ...testUser(nations) })
    assert.ok(!('error' in s))
    addClone(s.world, nations, nations.dnaById.get(nations.dnaIds[0])!, 14)
    const card = (id: CloneId) => runQuery(s, { type: 'clone', cloneId: id }) as CloneCardView
    const seen = new Set<string | null>()
    for (const c of Object.values(s.world.clones)) {
      assert.equal(card(c.id).nationality, nations.personById.get(c.dnaId)!.nationality, `clone ${c.id}`)
      seen.add(card(c.id).nationality)
    }
    assert.deepEqual([...seen].sort(), [...codes].sort())
    const first = Object.values(s.world.clones)[0]
    const byId = nations.personById as Map<DnaId, unknown>
    byId.delete(first.dnaId)
    assert.equal(card(first.id).nationality, null)
  },

  'CLN-020'(row) {
    const w = when(row)
    const want = /^(\d+) clones; .* hash to ([0-9a-f]{32})/.exec(row.expect)
    assert.ok(want, `unrecognised expect: ${row.expect}`)
    const world = createWorld(synthetic, { seed: need(w, 'seed'), userClubId: synthetic.league.clubIds[0] })
    const cs = Object.values(world.clones).sort((a, b) => a.id - b.id)
    assert.equal(cs.length, Number(want[1]))
    assert.equal(hash128(canonicalJson(cs.map((c) => [c.id, c.fidelity, c.realisation, Array.from(c.potential)]))), want[2])
  },
}
