// The draft's Restart: the worker drops the career, every store that holds a piece of it goes back to its first state, and the
// world draw opens on page 200 with a new seed, the DNA bank, the size, the coach and the first name kept (`restartDraw` in
// stores/session.ts). Under it lie the pages a career set up from Start walks: Start, page 140, page 145, the coach choice and the
// name. The name switch is the user's setting and stays.
//
// The worker answers `end-career` after every request sent before it, so each answer of the old career has landed before the stores
// are reset. The match store's module variables hold only a followed match, which the draft cannot have open.
import type { StoreApi } from 'zustand'

import { heldFocus, result } from './advance.ts'
import { request } from './engine.ts'
import { useCard, useNav } from './screens.ts'
import { forgetVersionCaches } from '../components/version-cache.ts'
import { useAlmanac } from '../stores/almanac.ts'
import { forgetBrands } from '../stores/brands.ts'
import { forgetKits } from '../stores/kits.ts'
import { useCareer } from '../stores/career.ts'
import { useDraft } from '../stores/draft.ts'
import { forgetEndedTalks, useEndedTalks } from '../stores/ended-talks.ts'
import { useFinances } from '../stores/finances.ts'
import { useKept } from '../stores/kept.ts'
import { useLeague } from '../stores/league.ts'
import { useMarket } from '../stores/market.ts'
import { useMatch } from '../stores/match.ts'
import { useNews } from '../stores/news.ts'
import { useNextManager } from '../stores/next-manager.ts'
import { forgetPeople } from '../stores/people.ts'
import { usePreMatch } from '../stores/prematch.ts'
import { useSession } from '../stores/session.ts'
import { forgetCardVersions, useSquad } from '../stores/squad.ts'
import { forgetRows, useTactics } from '../stores/tactics.ts'

const reset = <T>(store: StoreApi<T>) => store.setState(store.getInitialState(), true)

/** Every store that holds a piece of a career back to its first state (the way back to Start, and a resume). */
export function forgetCareer(): void {
  useCard.getState().close()
  reset(useCareer); reset(useDraft); reset(useLeague); reset(useNews); reset(useMatch); reset(useMarket)
  reset(usePreMatch); reset(useSquad); reset(useTactics); reset(useFinances); reset(useAlmanac); reset(useKept)   // the lists' kept search
  reset(useNextManager)
  reset(useEndedTalks)   // in memory only; the device key stays for the career resumed from Start
  forgetCardVersions()
  forgetBrands()
  // the managers' store and the next manager's list are read once per career version, and two careers meet at one version
  forgetPeople()
  // the stands' rows were read at a version the next career also starts at
  forgetRows()
  forgetKits()
  // the match reports' records and what was built from them were read at versions of the career left
  forgetVersionCaches()
  result.read = null
  heldFocus.pending = false
}

/** Drops the career and opens the world draw on a new seed, the coach and the name kept; false, with the career kept, when the
 *  worker refuses. */
export async function restartCareer(): Promise<boolean> {
  try {
    await request({ kind: 'session', body: { type: 'end-career' } })
  } catch {
    return false
  }
  const ended = useEndedTalks.getState().careerId
  if (ended !== null) forgetEndedTalks(ended)   // the dropped career's ended talks go with its save
  forgetCareer()
  // the new seed is set before the draw opens, so page 200 waits for its world and plays it
  const drawing = useSession.getState().restartDraw()
  const nav = useNav.getState()
  nav.reset({ name: 'start' })
  for (const name of ['almanacs', 'world-size', 'coach', 'first-name', 'draw'] as const) nav.push({ name })
  await drawing
  return true
}
