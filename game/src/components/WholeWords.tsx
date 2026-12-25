// a name's words stay whole on a line: each word is a nowrap span, joined by plain spaces, so a line breaks only between words and
// never after a hyphen inside one ("LAB-1", "André-Frank"); the text content is unchanged.
import { Fragment } from 'react'

export function WholeWords({ text }: { text: string }) {
  return (
    <>
      {text.split(' ').map((word, i) => (
        <Fragment key={i}>{i > 0 && ' '}<span className="whitespace-nowrap">{word}</span></Fragment>
      ))}
    </>
  )
}
