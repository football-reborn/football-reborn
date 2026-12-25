// the language flags, drawn as our own inline SVG in a 24 × 16 box (3:2) with a 1 px outline in the muted border colour
// (currentColor, set by the stylesheet), so they stand out on black and draw no emoji flag. The same drawings are the `flag`
// strings of PAGE_LANGS in game/pages/shared/lang-pages.js; a node test says the two are equal.
import { createElement } from 'react'
import type { Lang } from '../i18n/lang.ts'

export const FLAGS: Record<Lang, string> = {
  en: '<rect width="24" height="16" fill="#012169"/><path d="M0 0L24 16M24 0L0 16" fill="none" stroke="#ffffff" stroke-width="3.2"/><path d="M0 0L24 16M24 0L0 16" fill="none" stroke="#c8102e" stroke-width="1.2"/><path d="M12 0V16M0 8H24" fill="none" stroke="#ffffff" stroke-width="5"/><path d="M12 0V16M0 8H24" fill="none" stroke="#c8102e" stroke-width="3"/><rect x="0.5" y="0.5" width="23" height="15" fill="none" stroke="currentColor" stroke-width="1"/>',
  it: '<rect width="8" height="16" fill="#008c45"/><rect x="8" width="8" height="16" fill="#f4f5f0"/><rect x="16" width="8" height="16" fill="#cd212a"/><rect x="0.5" y="0.5" width="23" height="15" fill="none" stroke="currentColor" stroke-width="1"/>',
  es: '<rect width="24" height="16" fill="#aa151b"/><rect y="4" width="24" height="8" fill="#f1bf00"/><rect x="0.5" y="0.5" width="23" height="15" fill="none" stroke="currentColor" stroke-width="1"/>',
  pt: '<rect width="24" height="16" fill="#009739"/><path d="M12 2L22 8L12 14L2 8Z" fill="#fedd00"/><circle cx="12" cy="8" r="3.4" fill="#012169"/><rect x="0.5" y="0.5" width="23" height="15" fill="none" stroke="currentColor" stroke-width="1"/>',
  fr: '<rect width="8" height="16" fill="#000091"/><rect x="8" width="8" height="16" fill="#ffffff"/><rect x="16" width="8" height="16" fill="#e1000f"/><rect x="0.5" y="0.5" width="23" height="15" fill="none" stroke="currentColor" stroke-width="1"/>',
  de: '<rect width="24" height="16" fill="#000000"/><rect y="5.33" width="24" height="5.34" fill="#dd0000"/><rect y="10.67" width="24" height="5.33" fill="#ffcc00"/><rect x="0.5" y="0.5" width="23" height="15" fill="none" stroke="currentColor" stroke-width="1"/>',
  tr: '<rect width="24" height="16" fill="#e30a17"/><circle cx="9" cy="8" r="4" fill="#ffffff"/><circle cx="10" cy="8" r="3.2" fill="#e30a17"/><path d="M12.6 8L15.9 6.9L13.9 9.7V6.3L15.9 9.1Z" fill="#ffffff"/><rect x="0.5" y="0.5" width="23" height="15" fill="none" stroke="currentColor" stroke-width="1"/>',
  pl: '<rect width="24" height="8" fill="#ffffff"/><rect y="8" width="24" height="8" fill="#dc143c"/><rect x="0.5" y="0.5" width="23" height="15" fill="none" stroke="currentColor" stroke-width="1"/>',
  nl: '<rect width="24" height="5.33" fill="#ae1c28"/><rect y="5.33" width="24" height="5.34" fill="#ffffff"/><rect y="10.67" width="24" height="5.33" fill="#21468b"/><rect x="0.5" y="0.5" width="23" height="15" fill="none" stroke="currentColor" stroke-width="1"/>',
}

/** The drawing's shapes as elements: each is one self-closing tag of FLAGS, its attributes' names in React's spelling. */
function shapes(drawing: string) {
  return [...drawing.matchAll(/<(\w+) ([^>]*)\/>/g)].map(([, tag, attributes], i) => createElement(tag, {
    key: i,
    ...Object.fromEntries([...attributes.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name, value]) => [name === 'stroke-width' ? 'strokeWidth' : name, value])),
  }))
}

export function Flag({ lang, size = 24 }: { lang: Lang; size?: number }) {
  return (
    <svg className="flag" width={size} height={size * 2 / 3} viewBox="0 0 24 16" aria-hidden="true" data-lang={lang}>
      {shapes(FLAGS[lang])}
    </svg>
  )
}
