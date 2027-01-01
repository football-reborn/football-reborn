// Quick start: one tap from Start creates a career with the default choices (the official almanac, its suggested size, the
// first coach of page 150 at its opening with his drawn first name, the suggested club and the whole draft), passes the
// summer window days before the user's first friendly, declines every AI club's bid for one of his clones, and opens that
// friendly's pre-match over Home with Watch and Result only to press.
import { create } from 'zustand'

import { openPreMatch } from './advance.ts'
import { opensPreMatch } from './pacing.ts'
import { currentScreen, useNav } from './screens.ts'
import { useCareer } from '../stores/career.ts'
import { useLeague } from '../stores/league.ts'
import { booted, useSession } from '../stores/session.ts'
import type { AlmanacEntryView, CareerView, CommandBody, WorldSizeView } from '../worker/protocol.ts'

/** The quick start of this page: running while it works, failed when creating the career was refused. */
export const useQuickStart = create<{ running: boolean; failed: boolean }>(() => ({ running: false, failed: false }))

/** The seeds on which a career was made in this page: a second quick start takes a new seed. */
const madeSeeds = new Set<string>()

/** Whether two world sizes have the same leagues and second division. */
const sameSize = (a: WorldSizeView, b: WorldSizeView): boolean =>
  a.secunda === b.secunda && a.areas.length === b.areas.length && a.areas.every((area, i) => area === b.areas[i])

/** The official almanac as page 140 carries it, from the build's list when it has been read. */
function officialAlmanac(officials: AlmanacEntryView[] | null): AlmanacEntryView {
  return officials?.find((e) => e.kind === 'official') ?? { kind: 'official', name: '', repo: null, version: null, description: '', stars: null }
}

/**
 * The answer to the first waiting decision that is another club's bid for one of the user's clones: a purchase or a loan
 * request waits as a negotiation reply and is refused with walk-away; an AI buyer asking the user to wait for the money is
 * answered no. Any other decision, or none, gives null. The run opens no talks of its own, so every negotiation reply it
 * meets is an incoming bid.
 */
export function quickAnswer(career: CareerView): CommandBody | null {
  for (const d of career.decisions) {
    if (d.kind === 'negotiation-reply') return { type: 'walk-away', negotiationId: d.negotiationId }
    if (d.kind === 'wait-request') return { type: 'answer-wait', negotiationId: d.negotiationId, yes: false }
  }
  return null
}

/** Opens Home, or the draft while the career is still in it, after a step of the quick start failed. */
function openAfterFailure(): void {
  const career = useCareer.getState().career
  useLeague.getState().clearStop()
  useNav.getState().reset({ name: career?.phase.name === 'draft' ? 'draft' : 'home' })
}

export async function quickStart(): Promise<void> {
  if (useQuickStart.getState().running) return
  useQuickStart.setState({ running: true, failed: false })
  const nav = useNav.getState()
  nav.push({ name: 'loading', quick: true })
  try {
    await booted()
    if (useSession.getState().boot === 'pack-error') { nav.back(); return }

    // the official almanac in force
    let session = useSession.getState()
    if (session.almanacKind !== 'official') {
      if (!(await useSession.getState().chooseAlmanac(officialAlmanac(session.officials)))) { nav.back(); return }
      session = useSession.getState()
    }
    // its suggested size in force
    if (!session.sizes) await session.loadSizes()
    session = useSession.getState()
    if (!session.sizes) { nav.back(); return }
    if (!sameSize(session.sizes.chosen, session.sizes.suggested)) {
      if (!(await useSession.getState().chooseSize(session.sizes.suggested))) { nav.back(); return }
    }
    // no redraws, and the world drawn on the seed in force
    session = useSession.getState()
    const sizes = session.sizes
    if (!sizes) { nav.back(); return }
    const zeros = sizes.chosen.areas.map(() => 0)
    const redraws = session.redraws
    if (redraws.length !== zeros.length || redraws.some((n) => n !== 0)) useSession.setState({ redraws: zeros })
    await useSession.getState().loadDraw()
    // a seed on which no career was made in this page; a page opened with ?seed= keeps its seed until then
    while (madeSeeds.has(useSession.getState().seed)) await useSession.getState().restart()
    // the first coach of page 150 at its opening, with his drawn first name
    session = useSession.getState()
    if (!session.coaches || session.coaches.seed !== session.seed) await session.loadCoaches()
    session = useSession.getState()
    if (!session.draw || session.draw.seed !== session.seed) await session.loadDraw()
    session = useSession.getState()
    const coach = session.coaches?.coaches[0]
    const draw = session.draw
    if (!coach || !draw || draw.seed !== session.seed) { nav.back(); return }
    useSession.setState({ nameDraw: null, typedName: null })
    await useSession.getState().chooseCoach(coach.coachId)
    const picked = useSession.getState()
    if (picked.coachId !== coach.coachId || !picked.nameDraw) { nav.back(); return }
    const clubId = draw.suggested
    const league = draw.leagues.find((l) => l.divisions.some((d) => d.clubs.some((c) => c.clubId === clubId)))?.league ?? 0
    picked.chooseLeague(league)
    picked.chooseClub(clubId)

    const seed = picked.seed
    const created = await useCareer.getState().create()
    if (!created) {
      useQuickStart.setState({ failed: true })
      nav.back()
      return
    }
    madeSeeds.add(seed)

    try {
      if (!(await useCareer.getState().command({ type: 'auto-complete-draft' }))) { openAfterFailure(); return }
      await useCareer.getState().loadClubs()
      await useCareer.getState().loadHome()
      let reached = false
      for (let turn = 0; turn < 60 && !reached; turn++) {
        if (!(await useCareer.getState().simulate('next-decision', undefined, { parts: ['lineup', 'captains', 'tactics'], talks: false }))) break
        const stop = useLeague.getState().stop?.reason
        if (useCareer.getState().career?.decisions.length) {
          for (;;) {
            const now = useCareer.getState().career
            if (!now || now.decisions.length === 0) break
            const body = quickAnswer(now)
            if (!body) break
            if (!(await useCareer.getState().command(body))) break
          }
        }
        const after = useCareer.getState().career
        if (!after) break
        if (after.decisions.length > 0) break
        if (opensPreMatch(after)) { reached = true; break }
        if (stop !== 'decision') break
      }
      useLeague.getState().clearStop()
      const final = useCareer.getState().career
      if (!final || final.phase.name === 'draft') { openAfterFailure(); return }
      if (reached && opensPreMatch(final)) openPreMatch()
      else useNav.getState().reset({ name: 'home' })
    } catch {
      openAfterFailure()
    }
  } catch {
    // a request refused before the career exists: back to Start, where New career leads to the same step with its own message
    if (currentScreen(useNav.getState()).name === 'loading') useNav.getState().back()
  } finally {
    useQuickStart.setState({ running: false })
  }
}
