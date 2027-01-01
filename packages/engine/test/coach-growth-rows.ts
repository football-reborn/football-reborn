// SEA-033 (WM-314): a manager's developing moves the growth of his club's clones aged 21 or less.
import assert from 'node:assert/strict'

import { WM314, WM75, applyCommand, applyDevelopment, buildPackIndex, createCareer, type Clone, type CloneId, type Session } from '../src/index.ts'
import { syntheticRuntimePack, testUser } from './synthetic-pack.ts'

/** One matchday at the user's club and at an AI club under managers of `develop`: every clone's growth in years, by clone id. */
function growths(develop: number, xp: number) {
  const base = syntheticRuntimePack()
  const pack = buildPackIndex({ ...base, coaches: (base.coaches ?? []).map((c) => ({ ...c, develop })) }, 'synthetic')
  const s = createCareer(pack, { seed: 'sea-033', userClubId: pack.league.clubIds[0], ...testUser(pack) }) as Session
  assert.equal(s.world.userManager!.develop, develop)
  // the draft's end gives the AI clubs their coaches
  assert.ok(applyCommand(s, { type: 'auto-complete-draft' }).ok)
  const before = new Map(Object.values(s.world.clones).map((c) => [c.id, c.development.growthYears]))
  applyDevelopment(s, new Map<CloneId, number>(Object.values(s.world.clones).map((c) => [c.id, xp])))
  const managed = new Set(Object.values(s.world.coaches ?? {}).map((c) => c.clubId))
  managed.add(s.world.userClubId)
  return { s, managed, moved: (c: Clone) => s.world.clones[c.id].development.growthYears - before.get(c.id)! }
}

export function sea033(): void {
  for (const xp of [1.2, 0]) {
    const average = growths(0, xp), good = growths(2, xp), poor = growths(-1, xp)
    let user = 0, ai = 0, older = 0
    for (const c of Object.values(average.s.world.clones)) {
      const d = average.moved(c)
      if (d === 0) continue
      const young = average.s.world.season - c.birthSeason <= WM75.youthMaxAge && c.clubId !== null && average.managed.has(c.clubId)
      const sign = Math.sign(d)
      const want = (z: number) => d * (young ? 1 + sign * WM314.perZ * z : 1)
      assert.ok(Math.abs(good.moved(c) - want(2)) < 1e-9, `clone ${c.id}: ${good.moved(c)} against ${want(2)}`)
      assert.ok(Math.abs(poor.moved(c) - want(-1)) < 1e-9, `clone ${c.id}: ${poor.moved(c)} against ${want(-1)}`)
      if (!young) older++
      else if (c.clubId === average.s.world.userClubId) user++
      else ai++
    }
    assert.ok(user > 0 && ai > 0 && older > 0, `user ${user}, ai ${ai}, others ${older}`)
  }
}
