// WM-233's first name, checked as the user types on page 151 so the reason shows on one line before the engine is asked. The
// engine's firstNameError is the rule; game/test/names.test.ts holds this check to the same answers on its cases.
import { MAX_FIRST_NAME_LENGTH } from '../worker/protocol.ts'

export type FirstNameProblem = 'length' | 'digit' | 'chars' | 'capital'

export function firstNameProblem(name: string): FirstNameProblem | null {
  const chars = [...name]
  if (chars.length < 1 || chars.length > MAX_FIRST_NAME_LENGTH) return 'length'
  if (/\p{N}/u.test(name)) return 'digit'
  if (!/^[\p{L}\p{M}'’ -]+$/u.test(name)) return 'chars'
  const first = chars[0]
  if (!/\p{L}/u.test(first) || first !== first.toUpperCase()) return 'capital'
  return null
}
