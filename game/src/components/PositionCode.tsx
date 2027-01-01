// A position code shown on screen and the full name a screen reader says instead (UI-3480). The code stays in the tree under
// aria-hidden and the name sits beside it, visually hidden, so a control's accessible name holds the full name while the code
// remains what is seen. Both pieces go inside the element that held the code, so its class, test id and layout stay.
import { positionCode, positionName } from '../i18n/t.ts'

/** A position code that a screen reader says by its full name. */
export function PositionCode({ id }: { id: string }) {
  return <><span aria-hidden="true">{positionCode(id)}</span><span className="sr-only">{positionName(id)}</span></>
}

/** A whole line of text, shown with the code and said with the full name. */
export function ReadAs({ shown, said }: { shown: string; said: string }) {
  return <><span aria-hidden="true">{shown}</span><span className="sr-only">{said}</span></>
}
