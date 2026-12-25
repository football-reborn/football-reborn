// The people of the runtime pack the game loads: a spec reads a legend's or a coach's names from here, by id, so no game test
// carries a person's name.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import type { RuntimePack } from '@football-reborn/contract'
import { foldName } from '@football-reborn/engine'

const pack = JSON.parse(gunzipSync(readFileSync(new URL('../../build/runtime-pack.json.gz', import.meta.url))).toString('utf8')) as RuntimePack
const people = new Map(pack.people.map((p) => [p.id, p]))

export type PackPerson = RuntimePack['people'][number]

/** The person of the pack with this id; throws when the pack lacks him. */
export function packPerson(id: number): PackPerson {
  const p = people.get(id)
  if (!p) throw new Error(`the runtime pack holds no person ${id}`)
  return p
}

/** Part of his name, as a user types it: the first given name and the first four letters of the last family name, folded. */
export const partOfName = (p: PackPerson): string =>
  `${foldName(p.firstName).split(' ')[0]} ${foldName(p.lastName).split(' ').pop()!.slice(0, 4)}`
