// an amount typed in millions takes the point and the comma alike, whatever the phone's language, and shows the mark of the game's.

/** The typed text as a plain number's text, `8.3`: digits and one mark, point or comma. */
export function plainMillions(typed: string): string {
  const [whole, ...rest] = typed.replace(/,/g, '.').replace(/[^\d.]/g, '').split('.')
  return rest.length ? `${whole || '0'}.${rest.join('')}` : whole
}

/** What the input shows: the text being typed while it says the value (`8.` for 8, `8.30` for 8.3), else the value. */
export function shownMillions(draft: string, value: string): string {
  const same = value === '' ? draft === '' : Number(draft) === Number(value)
  return same ? draft : value
}
