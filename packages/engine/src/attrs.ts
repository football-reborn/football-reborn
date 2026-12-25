// The 60 sub-attributes in CATEGORY_GROUPS order (§5.8); engine code addresses an attribute only
// through ATTR_INDEX and CATEGORY_SLICE.
import { CATEGORY_GROUPS, type Category, type SubAttribute } from '@football-reborn/contract'

export const ATTRS: readonly SubAttribute[] = Object.values(CATEGORY_GROUPS).flat()
export const ATTR_INDEX = Object.fromEntries(ATTRS.map((a, i) => [a, i])) as Record<SubAttribute, number>
export const CATEGORY_OF = Object.fromEntries(
  Object.entries(CATEGORY_GROUPS).flatMap(([c, as]) => as.map((a) => [a, c])),
) as Record<SubAttribute, Category>
export const CATEGORY_SLICE = Object.fromEntries(
  Object.keys(CATEGORY_GROUPS).map((c, i) => [c, [i * 10, i * 10 + 10]]),
) as unknown as Record<Category, readonly [number, number]>

/** A Uint8Array wraps modulo 256, so every attribute value is clamped to 1–255 before assignment. */
export const clampByte = (x: number): number => (x < 1 ? 1 : x > 255 ? 255 : x)
