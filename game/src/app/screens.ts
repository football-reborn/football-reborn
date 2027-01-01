// The screen set and the navigation store (runtime-design §12.1): no router library, a stack of screens with push, back and reset.
// The stack keeps the scroll each screen was left at, and the last move, for the shell's one scroll rule (scroll.ts).
import { create } from 'zustand'

import type { CupId } from '../worker/protocol.ts'
import { scrollNow, toTop } from './scroll.ts'
import { useKept } from '../stores/kept.ts'

export type Screen =
  | { name: 'intro' }                           // the start mockup's intro, at every load, before Start
  | { name: 'start' }
  | { name: 'how-to' }                          // the guide page, opened from Start and from Home's foot
  | { name: 'world-size' }                     // page 145, the world's size, before the coach
  | { name: 'almanacs' }
  | { name: 'coach'; next?: true }               // `next`, the next manager after the user's retired, from Home's decision
  | { name: 'first-name'; next?: true }
  | { name: 'draw' }
  | { name: 'new-career' }
  | { name: 'loading'; quick?: true }           // `quick`, the quick start's own line while it creates the career
  | { name: 'draft' }
  | { name: 'home' }
  | { name: 'board' }                           // WM-280, WM-281: the user's board, opened from Home's Board confidence row
  | { name: 'squad'; clubId?: number; fromCard?: number }   // the user's squad from the tab; another club's from Home's next fixture; from a card, Back reopens it
  | { name: 'tactics' }
  | { name: 'league'; open?: CompetitionOpen }  // Table, Fixtures and Top scorers; Competitions, opened on a section or a cup
  | { name: 'matchday-result'; matchday: number }   // the summary of the user's league match
  | { name: 'cup-result'; date: number }            // the summary of the user's cup match of the cup day
  | { name: 'friendly-result'; day: number }        // the summary of the user's friendly of a window day
  | { name: 'round-results'; round: Round }         // the round's results after a summary: the league matchday, the cup date, or the friendly day
  | { name: 'match-report'; competition: number; fixture: number; round: Round }   // a played match's report, as the engine's match-report takes it, titled by its round
  | { name: 'played-match'; match: PlayedMatch }   // a played league fixture or cup match opened from Fixtures or a cup's fixtures
  | { name: 'pre-match' }                       // the user's next match before it is played: Watch or Result only
  | { name: 'match-chronicle' }                 // the followed match, minute by minute
  | { name: 'season-complete' }
  | { name: 'newspaper-archive' }              // this season's issues and the earlier seasons' reviews
  | { name: 'newspaper-issue'; season: number; tag: string }   // one archived issue, read-only
  | { name: 'transfers' }                      // the season's transfer news
  | { name: 'market' }                         // Search and Negotiations
  | { name: 'almanac' }                        // the Almanac, Legends and World; from Home's head
  | { name: 'almanac-legend'; dnaId: number; fromCard?: number }   // a legend's page; from a card, Back reopens it
  | { name: 'almanac-clone'; cloneId: number } // a retired clone's record
  | { name: 'almanac-coach'; record: number }  // a retired coach's record (WM-238)
  | { name: 'almanac-manager'; clubId: number; fromCard?: true }   // a manager at work's record; from his card, Back reopens it
  | { name: 'youth-draft' }                    // the youth draft's board of prospects
  | { name: 'retirements' }                    // the clones who retired at the last rollover
  | { name: 'history' }                        // every finished season's champions, cup winners and the user's finish
  | { name: 'user-seasons' }                   // G418: the user's seasons by the managers he had

/** where Competitions opens: a section, and in a cup section the cup. */
export type CompetitionOpen = { section: 'leagues'; division?: number } | { section: 'national' | 'international'; cup: CupId }

/** a round of the user's matches: a league matchday, a cup date, or a summer window's friendly day. */
export type Round = { kind: 'league'; matchday: number } | { kind: 'cup'; date: number } | { kind: 'friendly'; day: number }

/** the summary screen of a played round. */
export function summaryOf(round: Round): Screen {
  if (round.kind === 'league') return { name: 'matchday-result', matchday: round.matchday }
  if (round.kind === 'cup') return { name: 'cup-result', date: round.date }
  return { name: 'friendly-result', day: round.day }
}

/** a played match opened from Fixtures or a cup's fixtures: a league fixture by its division and index, or a cup tie by its cup,
 *  date and clubs. */
export type PlayedMatch = { division: number; index: number } | { cup: CupId; date: number; homeId: number; awayId: number }

export interface Nav {
  stack: Screen[]
  /** the window's scroll each screen of the stack was left at, the top's own entry unused; Back returns to it. */
  ys: number[]
  /** the last move, which the app shell places the scroll after: a screen opened (its top or anchor), or Back to `y`. */
  move: { n: number; back: boolean; y: number }
  push(s: Screen): void
  back(): void
  reset(s: Screen): void
}

export const useNav = create<Nav>((set) => ({
  stack: [{ name: 'intro' }],
  ys: [0],
  move: { n: 0, back: false, y: 0 },
  push: (s) => {
    const y = scrollNow()
    toTop()
    set((n) => ({ stack: [...n.stack, s], ys: [...n.ys.slice(0, -1), y, 0], move: { n: n.move.n + 1, back: false, y: 0 } }))
  },
  back: () => set((n) => (n.stack.length > 1
    ? { stack: n.stack.slice(0, -1), ys: n.ys.slice(0, -1), move: { n: n.move.n + 1, back: true, y: n.ys[n.ys.length - 2] ?? 0 } }
    : {})),
  reset: (s) => {
    toTop()
    // a list's kept search lasts while a Back can return to it; a new stack (a tab, Home after a step) opens each list plain
    useKept.setState({ lists: {} })
    set((n) => ({ stack: [s], ys: [0], move: { n: n.move.n + 1, back: false, y: 0 } }))
  },
}))

export const currentScreen = (n: Nav): Screen => n.stack[n.stack.length - 1]

/**
 * The player card: a popup over the screen it was opened from, so that screen stays as it was. Opening it adds a browser history
 * entry, so the system Back closes it; the close key and a tap outside go back through that entry too.
 */
export interface CardPopup {
  cloneId: number | null
  /** the scroll of the screen under the card when it opened, and the navigation move it opened on. */
  under: { y: number; n: number } | null
  /** Opens the card over the screen at its scroll now, or at `underY`, the place a Back is still restoring (the legend's Back). */
  open(cloneId: number, underY?: number): void
  close(): void
}

const CARD_STATE = 'fr-card'
export const useCard = create<CardPopup>((set, get) => ({
  cloneId: null,
  under: null,
  open: (cloneId, underY) => {
    if (get().cloneId !== null) return
    try { history.pushState({ [CARD_STATE]: cloneId }, '') } catch { /* no history: the close key still closes it */ }
    set({ cloneId, under: { y: underY ?? scrollNow(), n: useNav.getState().move.n } })
  },
  close: () => {
    if (get().cloneId === null) return
    const state: unknown = typeof history === 'undefined' ? null : history.state
    if (state && typeof state === 'object' && CARD_STATE in state) history.back()   // popstate below closes it
    else set({ cloneId: null })
  },
}))
// the card closes when its entry is left; the entry of a sheet opened over it (the person card) popped leaves the card's on top,
// and it stays
if (typeof window !== 'undefined') addEventListener('popstate', (e) => {
  const st: unknown = e.state
  if (useCard.getState().cloneId !== null && !(st && typeof st === 'object' && CARD_STATE in st)) useCard.setState({ cloneId: null })
})
