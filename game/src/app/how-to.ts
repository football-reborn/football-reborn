// The How to play page's content: the two groups of closed sections, the game word each placeholder of their texts stands for,
// and the label of each picture. The texts live in the catalogues as how.* keys; this file only says which key each section
// shows, in what order, and which words of a sentence are the names of the game's own keys and labels.
import type { Key } from '../i18n/en.ts'
import { t, type Params } from '../i18n/t.ts'

/** The six pictures a section may show, each drawn by HowToPicture from the game's own components. */
export type HowToPictureId = 'bar' | 'squad' | 'card' | 'tactics' | 'league' | 'market'

/** Each picture's label for a screen reader. */
export const HOW_TO_PICTURES: Record<HowToPictureId, Key> = {
  bar: 'how.pic.bar',
  squad: 'how.pic.squad',
  card: 'how.pic.card',
  tactics: 'how.pic.tactics',
  league: 'how.pic.league',
  market: 'how.pic.market',
}

/** The word a placeholder of a how.* text stands for: the key or label the game uses for that thing. */
export const HOW_TERMS = {
  drawAll: 'tt.draw-all',
  redraw: 'tt.new-draw',
  pick: 'draft.pick',
  skip: 'draft.skip',
  draftAuto: 'draft.auto-pick',
  complete: 'draft.auto-complete',
  home: 'tab.home',
  squad: 'tab.squad',
  tactics: 'tab.tactics',
  league: 'tab.league',
  market: 'tab.market',
  clones: 'names.clone',
  legends: 'names.dna',
  next: 'tab.next-day',
  play: 'tab.play',
  simulate: 'home.simulate',
  almanac: 'home.almanac',
  careers: 'home.to-start',
  auto: 'tactics.auto-pick',
  balanced: 'lineup.policy.balanced',
  best: 'lineup.policy.best',
  turnover: 'lineup.policy.turnover',
  young: 'lineup.policy.youth',
  resultOnly: 'prematch.result-only',
  watch: 'tab.watch',
  changes: 'match.stop',
  search: 'market.tab.search',
  negotiations: 'market.tab.negotiations',
  finances: 'market.tab.finances',
  reach: 'market.reach',
  offer: 'card.offer',
  transfers: 'market.transfers',
} as const satisfies Record<string, Key>

export type HowToTerm = keyof typeof HOW_TERMS

/** A section of the page: its heading, the text and points under it, and the picture it may show. */
export interface HowToSection {
  id: string
  title: Key
  text?: Key
  points?: readonly Key[]
  picture?: HowToPictureId
}

/** A group of sections under one heading. */
export interface HowToGroup {
  id: string
  title: Key
  sections: readonly HowToSection[]
}

export const HOW_TO_GROUPS: readonly HowToGroup[] = [
  {
    id: 'before',
    title: 'how.before',
    sections: [
      { id: 'world', title: 'how.world', text: 'how.world.text' },
      { id: 'coach', title: 'how.coach', text: 'how.coach.text' },
      { id: 'club', title: 'how.club', text: 'how.club.text' },
      { id: 'draft', title: 'how.draft', text: 'how.draft.text', points: ['how.draft.1', 'how.draft.2', 'how.draft.3'] },
    ],
  },
  {
    id: 'during',
    title: 'how.during',
    sections: [
      { id: 'bar', title: 'how.bar', text: 'how.bar.text', picture: 'bar' },
      { id: 'names', title: 'how.names', text: 'how.names.text' },
      { id: 'home', title: 'tab.home', points: ['how.home.1', 'how.home.2', 'how.home.3', 'how.home.4', 'how.home.5'] },
      { id: 'squad', title: 'tab.squad', points: ['how.squad.1', 'how.squad.2', 'how.squad.3', 'how.squad.4', 'how.squad.5'], picture: 'squad' },
      { id: 'card', title: 'how.card', text: 'how.card.text', points: ['how.card.1', 'how.card.2'], picture: 'card' },
      { id: 'tactics', title: 'tab.tactics', points: ['how.tactics.1', 'how.tactics.2', 'how.tactics.3'], picture: 'tactics' },
      { id: 'match', title: 'how.match', text: 'how.match.text', points: ['how.match.1', 'how.match.2', 'how.match.3'] },
      { id: 'league', title: 'tab.league', text: 'how.league.text', points: ['how.league.1'], picture: 'league' },
      { id: 'market', title: 'tab.market', points: ['how.market.1', 'how.market.2', 'how.market.3', 'how.market.4', 'how.market.5'], picture: 'market' },
      { id: 'youth', title: 'youth.title', text: 'how.youth.text' },
      { id: 'almanac', title: 'almanac.title', text: 'how.almanac.text' },
    ],
  },
]

/** The control character that wraps a term in howToText's answer, so a screen can draw it bold. */
export const HOW_TO_BOLD = '\u0001'

const placeholders = (text: string): string[] => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))]

/** A term's label, with the trailing ellipsis of Simulate to… left out: in a sentence it is not a key of its own. */
function termText(name: string): string {
  const key = HOW_TERMS[name as HowToTerm]
  if (!key) throw new Error(`how-to: no term for {${name}}`)
  const text = t(key)
  return key === 'home.simulate' ? text.replace(/\s*…$/, '') : text
}

/** A how.* text with each placeholder replaced by its game word, wrapped in HOW_TO_BOLD. */
export function howToText(key: Key): string {
  const template = t(key)
  const names = placeholders(template)
  if (names.length === 0) return template
  const params: Params = {}
  for (const name of names) params[name] = `${HOW_TO_BOLD}${termText(name)}${HOW_TO_BOLD}`
  return t(key, params)
}
