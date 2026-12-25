// The list rows UI-853 and UI-855 (specs/game-ui-sponsors.tsv, runtime-design §12.10), run by sponsors.test.ts and
// specs/adapters/game-ui-sponsors.ts: how the game reads a list of sponsors, and that the engine's output never depends on it.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { pendingDecisions, worldHash } from '@football-reborn/engine'

import { SPONSOR_NAMES } from '../src/i18n/sponsors.ts'
import { parseSponsorList } from '../src/sponsors/list.ts'
import { applySponsorList, sponsorShown, useSponsors } from '../src/sponsors/store.ts'
import { answer, fixtureHost, resultOf, syntheticPack } from './fixture.ts'
import { testCoach } from '../../packages/engine/test/synthetic-pack.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const LIST_URL = 'https://www.example.org/sponsors.json'
const ORIGIN = new URL(LIST_URL).origin

/** A list of version 1 holding `sponsors`, as the website would answer it. */
const listText = (sponsors: unknown[], version: unknown = 1) => JSON.stringify({ version, sponsors })

/**
 * UI-853: a list that is not JSON or of another version is not used; a bad or repeated slot or a bad name drops its entry; a bad
 * logo or link is dropped from its entry; a slot left out shows the setting's invented name with no logo and no link.
 */
export function ui853(): void {
  const good = { slot: 0, name: 'Good Company', logo: '/sponsors/good.svg', link: 'https://good.example/' }
  assert.equal(parseSponsorList('not json', LIST_URL), null)
  assert.equal(parseSponsorList('[]', LIST_URL), null)
  assert.equal(parseSponsorList(listText([good], 2), LIST_URL), null)
  assert.equal(parseSponsorList(listText([good], '1'), LIST_URL), null)
  assert.equal(parseSponsorList(JSON.stringify({ version: 1 }), LIST_URL), null)

  const entries = parseSponsorList(listText([
    good,
    { slot: 0, name: 'Repeated slot' },
    { slot: 48, name: 'Slot too high' }, { slot: -1, name: 'Slot below zero' }, { slot: 1.5, name: 'Half slot' }, { slot: '2', name: 'Slot as text' },
    { slot: 3, name: '' }, { slot: 4, name: 'x'.repeat(41) }, { slot: 5, name: 'Bell\u0007name' }, { slot: 6, name: 7 }, { slot: 14, name: '   ' },
    { slot: 7, name: 'Foreign logo', logo: 'https://other.example/sponsors/x.svg' },
    { slot: 8, name: 'Logo outside the folder', logo: '/x.svg' },
    { slot: 9, name: 'Script logo', logo: 'javascript:alert(1)' },
    { slot: 10, name: 'GIF logo', logo: '/sponsors/x.gif' },
    { slot: 11, name: 'Plain link', link: 'http://plain.example/' },
    { slot: 12, name: 'Script link', link: 'javascript:alert(1)' },
    { slot: 15, name: 'Logo climbing out', logo: '/sponsors/../secret.svg' },
    null, 'text', 17,
  ]), LIST_URL)
  assert.ok(entries, 'a list of version 1 with some bad entries is used')
  const bySlot = new Map(entries.map((e) => [e.slot, e]))
  assert.deepEqual([...bySlot.keys()].sort((a, b) => a - b), [0, 7, 8, 9, 10, 11, 12, 15])
  assert.deepEqual(bySlot.get(0), { slot: 0, name: 'Good Company', logo: `${ORIGIN}/sponsors/good.svg`, link: 'https://good.example/' })
  for (const slot of [7, 8, 9, 10, 15]) assert.equal(bySlot.get(slot)!.logo, null, `slot ${slot}: the logo is dropped`)
  for (const slot of [11, 12]) assert.equal(bySlot.get(slot)!.link, null, `slot ${slot}: the link is dropped`)

  // the app shows what the list gives, and a slot left out as the setting's invented company, with no logo and no link
  applySponsorList(entries, { [`${ORIGIN}/sponsors/good.svg`]: 'blob:good' })
  assert.deepEqual(sponsorShown(0), { name: 'Good Company', logo: 'blob:good', link: 'https://good.example/' })
  assert.deepEqual(sponsorShown(7), { name: 'Foreign logo', logo: null, link: null })
  for (const slot of [1, 2, 13, 47]) assert.deepEqual(sponsorShown(slot), { name: SPONSOR_NAMES[slot], logo: null, link: null })
  // a logo that could not be read shows the name in its place: no image for it
  applySponsorList(entries, {})
  assert.deepEqual(sponsorShown(0), { name: 'Good Company', logo: null, link: 'https://good.example/' })
}

/** Every file under `dir` (relative to the repo) whose name ends in .ts or .tsx. */
function sources(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => path.join(e.parentPath, e.name))
}

/**
 * UI-855: no source of the engine or the worker imports the sponsors module or names the list's address; the world's hash after
 * the same commands is the same whatever list the app holds.
 */
export async function ui855(): Promise<void> {
  const named: string[] = []
  for (const file of [...sources('packages/engine/src'), ...sources('game/src/worker')]) {
    const text = fs.readFileSync(file, 'utf8')
    if (/['"][^'"\n]*\bsponsors\/[^'"\n]*['"]/.test(text) || text.includes('sponsors.json')) named.push(path.relative(ROOT, file))
  }
  assert.deepEqual(named, [])

  const lists = [
    parseSponsorList(listText(Array.from({ length: 48 }, (_, slot) => ({ slot, name: `First ${slot}`, link: `https://first-${slot}.example/` }))), LIST_URL)!,
    parseSponsorList(listText(Array.from({ length: 48 }, (_, slot) => ({ slot, name: `Second ${slot}` }))), LIST_URL)!,
  ]
  const hashes: string[] = []
  for (const list of lists) {
    applySponsorList(list, {})
    const h = fixtureHost()
    resultOf(await h.session({ type: 'new-career', clubId: syntheticPack().league.clubIds[2], seed: 'g170', coachId: testCoach(syntheticPack()) }))
    resultOf(await h.command({ type: 'auto-complete-draft' }))
    for (let day = 0; day < 3; day++) {
      for (const d of pendingDecisions(h.host.session()!)) resultOf(await h.command(answer(d)))
      resultOf(await h.command({ type: 'advance-window-day' }))
    }
    hashes.push(String(worldHash(h.host.session()!.world)))
  }
  assert.equal(hashes[0], hashes[1])
  useSponsors.setState(useSponsors.getInitialState(), true)
}
