// What every query shares: its arguments, their checks and the rejection.
import type { ClubId } from '../ids.ts'
import { SLOTS } from '../positions.ts'
import type { Query, SquadSortKey, ViewOf } from '../queries.ts'
import type { Role, Session, Slot, World } from '../types.ts'
import type { QueryRejectedView, QueryRejectionCode, ViewContext } from '../views.ts'
import { VISIBLE_CATEGORIES } from '../visible.ts'
import { ROLES } from '../world.ts'

export const reject = (code: QueryRejectionCode): QueryRejectedView => ({ kind: 'query-rejected', code })
export const isInt = (x: unknown): x is number => Number.isInteger(x)
export const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
export const optional = (x: unknown, ok: (v: unknown) => boolean): boolean => x === undefined || ok(x)
export const isRole = (x: unknown): boolean => ROLES.includes(x as Role)
export const isSlot = (x: unknown): boolean => SLOTS.includes(x as Slot)

/** The keys a squad list sorts by; the worker's decoder reads them too. */
export const SQUAD_SORT_KEYS: readonly SquadSortKey[] = ['age', 'condition', 'marketValue', 'wage', 'contractEnd', ...VISIBLE_CATEGORIES]

/** What a query reads: the session, its view context, its world and the user's club. */
export interface Ask { session: Session; ctx: ViewContext; world: World; user: ClubId | null }
/** A query of type K as it arrives: its fields are checked before they are read. */
export type Asked<K extends Query['type']> = Record<string, unknown> & Extract<Query, { type: K }>
/** One function per query. */
export type Answers = { [K in Query['type']]: (q: Asked<K>, ask: Ask) => ViewOf[K] | QueryRejectedView }
