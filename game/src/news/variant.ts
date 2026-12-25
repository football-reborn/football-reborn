// The template variant of a news item (runtime-design §12.9): the FNV-1a 32-bit hash of `season|tag|itemKey` modulo the case's
// variant count. No randomness, so an issue reads the same on every render, after a load and on another device.
const OFFSET = 0x811c9dc5
const PRIME = 0x01000193

/** FNV-1a over the UTF-8 bytes of `text`, as an unsigned 32-bit integer. */
export function fnv1a(text: string): number {
  let h = OFFSET
  for (const byte of new TextEncoder().encode(text)) {
    h ^= byte
    h = Math.imul(h, PRIME) >>> 0
  }
  return h >>> 0
}

/** The variant index, 0…count − 1, of the item `itemKey` in the issue `tag` of `season`. */
export function pickVariant(season: number, tag: string, itemKey: string, count: number): number {
  if (!Number.isInteger(count) || count < 1) throw new RangeError(`pickVariant: count ${count}`)
  return fnv1a(`${season}|${tag}|${itemKey}`) % count
}
