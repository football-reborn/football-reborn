// The build's own sponsors list and logos for the e2e suite: game/test/settings.env points the build's sponsors folder at
// game/e2e/sponsors, whose PNG logos sit beside the list and the other logos in game/src/assets/sponsors.
import fs from 'node:fs'

/** One taken slot of a sponsors list. */
export interface SponsorEntry { slot: number; name: string; logo?: string; link?: string }
/** A sponsors list, as list.json writes it. */
export interface SponsorList { version: number; sponsors: SponsorEntry[] }

/** The build's own list (game/e2e/sponsors/list.json). */
export function buildSponsors(): SponsorList {
  return JSON.parse(fs.readFileSync(new URL('./sponsors/list.json', import.meta.url), 'utf8')) as SponsorList
}

/** A logo's bytes from game/e2e/sponsors/ else game/src/assets/sponsors/, or null when neither has it. */
export function buildLogo(file: string): Buffer | null {
  for (const folder of ['./sponsors/', '../src/assets/sponsors/']) {
    const at = new URL(file, new URL(folder, import.meta.url))
    if (fs.existsSync(at)) return fs.readFileSync(at)
  }
  return null
}
