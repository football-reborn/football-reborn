// The accessible name of a clone's row and the prefix rule the game's controls share (G374): a control's name starts with
// the text it shows, so saying what is written presses it. The row's name leads with the clone's name (or, in a match's
// changes sheet, the place), then the figures with the column's own word, then its marks, all comma separated.
import type { Key } from './en.ts'
import { t } from './t.ts'

/** A control's name: the text it shows, then `label` when `label` does not already start with it. */
export function withShown(shown: string, label: string): string {
  const fold = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()
  const first = fold(shown), rest = fold(label)
  if (first === '' || rest.startsWith(first)) return label
  return `${shown}, ${label}`
}

export interface CloneRowLabelInput {
  /** The names shown, in order: the DNA's and the clone's in the draft; the clone's alone elsewhere. */
  names: readonly string[]
  /** The shirt number shown before the name. */
  shirt?: number | string | null
  position?: string | null
  age?: number | string | null
  categories?: readonly { category: string; value: string }[]
  /** A contract view's named figures, in the order the row shows them (value, wage, contract's end). */
  contract?: readonly { label: string; value: string }[]
  condition?: number | string | null
  /** The level in the slot, in words. */
  fit?: string | null
  club?: string | null
  /** The value as the row writes it, without the credits glyph. */
  value?: string | null
  rating?: string | null
  /** The form line in words, already localised (`Form 6.5, rising`). */
  form?: string | null
  /** The marks at the end: Academy, For sale, an injury, an agreed move, a status line. */
  marks?: readonly (string | false | null | undefined)[]
  /** A match's changes sheet leads with the place (`GK`), then the clone's name. */
  lead?: 'name' | 'position'
}

const clean = (s: string | number | false | null | undefined): string => (s === false || s === null || s === undefined ? '' : String(s).trim())
const named = (label: string, value: string | number | null | undefined): string => {
  const v = clean(value)
  return v === '' ? '' : `${label} ${v}`
}

/** The comma-separated accessible name of a clone's row. */
export function cloneRowLabel(input: CloneRowLabelInput): string {
  const names = input.names.map(clean).filter(Boolean)
  const marks = (input.marks ?? []).map(clean).filter(Boolean)
  if (input.lead === 'position') {
    return [
      clean(input.position), ...names, clean(input.fit), named(t('match.col.rating'), input.rating), named(t('card.condition'), input.condition),
      clean(input.form), ...marks,
    ].filter(Boolean).join(', ')
  }
  return [
    ...names,
    clean(input.shirt), clean(input.position), named(t('draft.col.age'), input.age),
    ...(input.categories ?? []).map((c) => named(t(`cat.${c.category}` as Key), c.value)),
    ...(input.contract ?? []).map((c) => named(c.label, c.value)),
    clean(input.fit), named(t('card.condition'), input.condition), clean(input.club), named(t('table.extra.value'), input.value),
    ...marks,
  ].filter(Boolean).join(', ')
}
