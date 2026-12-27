// UI-542, UI-543: on the e2e career at summer-window day 1, the user's clone a renewal before his last season is shown on: the
// first by id, no youth agreement, whose contract runs two seasons past this one (the latest-running one when none does), with his
// demand (WM-96), and his age, ambition and place for WM-97's floor. Found by playing the career the game's worker plays
// (one-sale.ts's e2eCareer).
import { ageOf, ambitionZ, demand, type ClubId } from '../../packages/engine/src/index.ts'
import { e2eCareer } from './one-sale.ts'

/** The clone, the season now, his contract's last season and wage, his demand in k a matchday and years, and his age, ambition and place in a renewal. */
export interface OneRenewal { cloneId: number; season: number; until: number; wageK: number; demandWageK: number; demandYears: number; age: number; ambition: number; starter: boolean }

export function oneRenewal(seed: string): OneRenewal {
  const { s } = e2eCareer(seed)
  const w = s.world, user = w.userClubId as ClubId
  const own = Object.values(w.clones).filter((c) => c.clubId === user && c.contract && !c.contract.academy && c.contract.untilSeason > w.season)
    .sort((a, b) => a.id - b.id)
  const c = own.find((x) => x.contract!.untilSeason === w.season + 2) ?? own.sort((a, b) => b.contract!.untilSeason - a.contract!.untilSeason)[0]
  if (!c) throw new Error('the user\'s club holds no clone with seasons left')
  const d = demand(w, s.derived, c.id)
  return {
    cloneId: c.id, season: w.season, until: c.contract!.untilSeason, wageK: c.contract!.wageK, demandWageK: d.wageK, demandYears: d.years,
    age: ageOf(c, w.season), ambition: ambitionZ(c), starter: (w.clubs[user].lineup?.starters ?? []).includes(c.id),
  }
}
