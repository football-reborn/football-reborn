// runtime-design §12.10: the sponsors the app shows, by WM-239 brand index. The list in force and the address each of its logos is
// shown from (a bundled file, or an object URL of the answer read or kept); `version` counts the lists applied, so a screen that
// shows a sponsor draws it again when the list changes. Before any list is applied, and for a slot the list leaves out, the
// setting's invented company shows, with no logo and no link. Node-safe: the news templates and the tests read it.
import { create } from 'zustand'

import { SPONSOR_NAMES } from '../i18n/sponsors.ts'
import type { SponsorEntry } from './list.ts'

interface Sponsors {
  bySlot: Record<number, SponsorEntry>
  /** The address each logo is shown from, by the logo's address in the list; a logo that could not be read has none. */
  images: Record<string, string>
  version: number
}

export const useSponsors = create<Sponsors>(() => ({ bySlot: {}, images: {}, version: 0 }))

/** The list `entries` in force, its logos shown from `images`. */
export function applySponsorList(entries: SponsorEntry[], images: Record<string, string>): void {
  useSponsors.setState((s) => ({ bySlot: Object.fromEntries(entries.map((e) => [e.slot, e])), images, version: s.version + 1 }))
}

/** What the app shows for a brand: its name, the address its logo is shown from, its link. */
export interface SponsorShown { name: string; logo: string | null; link: string | null }

export function sponsorShown(brand: number): SponsorShown {
  const { bySlot, images } = useSponsors.getState()
  const e = bySlot[brand]
  if (!e) return { name: SPONSOR_NAMES[brand] ?? '', logo: null, link: null }
  return { name: e.name, logo: (e.logo && images[e.logo]) || null, link: e.link }
}

/** The name the app shows for a brand; an empty string for an index outside 0…47. */
export const sponsorName = (brand: number): string => sponsorShown(brand).name
