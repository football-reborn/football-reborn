// Type declarations for kits.mjs: the match page's kit rule, which the game's pre-match draws each club's shirt with.
// Plain declarations of the module's exports, so the game's TypeScript can import matchKit and its kit shapes.

export const COLOURS: Record<string, string>
export function lab(hex: string): [number, number, number]

export interface KitSource {
  shirt: string
  pattern: string
  patternColour: string | null
  trim: string
  shorts: string
  socks: string
  description: string
}

export interface Kit {
  shirt: string
  p2: string
  pat: 'plain' | 'stripes' | 'hoops' | 'halves' | 'sash'
  n: number
  trim: string
  sleeve: string
  shorts: string
  socks: string
  mark: string
  rim: string
  label: string
  gk?: Kit
}

interface FinishSource {
  shirt: string
  pat?: Kit['pat']
  p2?: string
  n?: number
  trim: string
  sleeve?: string
  shorts: string
  socks?: string
  label?: string
}

export function finish(k: FinishSource): Kit
export function kitsClash(h: Kit, a: Kit): boolean
export function realKit(k: KitSource | null | undefined): Kit | null

export const REF_BLACK: string
export const REF_COLOURS: Record<string, string>
export function refKit(kit: readonly Kit[]): Kit

export interface KitClub {
  home: KitSource | null
  away: KitSource | null
  colours: [string, string]
}

export function matchKit(h: KitClub, a: KitClub): { kit: [Kit, Kit]; ref: Kit; rule: string }
