// The world's save form (runtime-design §9.15): `encodeWorld` turns the world into plain JSON, `decodeWorld` checks JSON
// with validate-world.ts and builds the world from it. The only typed array of a world, a clone's `potential`, becomes an
// integer array; every other value is JSON already. worldHash hashes this same form, so a world decoded from its encoding has
// the hash of the world it came from (SAV-001). The save holds no current attribute, slot value or other cache: Derived is
// rebuilt from the decoded world (DEC-15, SAV-003).
import { roleOfSlot } from './positions.ts'
import type { Clone, World } from './types.ts'
import { validateWorld, type WorldError } from './validate-world.ts'

/** packages/engine/package.json's version, which a save records for diagnostics (runtime-design §13.1); codec.test.ts holds them equal. */
export const ENGINE_VERSION = '0.1.0'

/** A clone in the save: `potential` as integers 1–255 in ATTRS order. */
export type CloneJson = Omit<Clone, 'potential'> & { potential: number[] }
/** The world in the save (worldVersion 2): its clones as CloneJson, everything else as the World holds it. */
export type WorldJson = Omit<World, 'clones'> & { clones: Record<number, CloneJson> }

/**
 * The world as plain JSON. The result shares every object but the clones with `world`, so it is serialized before the world
 * changes again.
 */
export function encodeWorld(world: World): WorldJson {
  const clones: Record<number, CloneJson> = {}
  for (const c of Object.values(world.clones)) clones[c.id] = { ...c, potential: Array.from(c.potential) }
  return { ...world, clones }
}

/**
 * The world `json` encodes, or every error of runtime-design §9.15's checks (at most 50). The world is built from json's own
 * objects, so json is not used again after a successful decode. No check reads the pack: a save loads with a pack that lacks
 * some of its DNA or clubs, and binding.ts reports the drift (DEC-12).
 */
export function decodeWorld(json: unknown): { world: World } | { errors: WorldError[] } {
  const errors = validateWorld(json)
  if (errors.length) return { errors }
  const w = json as WorldJson
  const clones: Record<number, Clone> = {}
  for (const c of Object.values(w.clones)) {
    const role = roleOfSlot(c.mainPosition)
    clones[c.id] = { ...c, potential: Uint8Array.from(c.potential), ...(c.role !== role ? { role } : {}) }
  }
  return { world: { ...w, clones } as World }
}
