// Small glyphs drawn as flat polygons in the text's colour (P8): the search field's magnifying glass, the name switch's two opposed
// arrows, page 140's (i) and the tick on the current language row. 24 × 24 units, even-odd fill, no stroke.
const PATHS = {
  // an octagonal lens with its hole, and a handle cut square at 45°
  search: 'M9 2L14 2L17 5L17 10L14 13L9 13L6 10L6 5Z M10 5L13 5L14 6L14 9L13 10L10 10L9 9L9 6Z M14.5 12.5L16.5 10.5L22 16L20 18Z',
  // two arrows, the upper pointing right, the lower pointing left
  switch: 'M3 6L16 6L16 2L22 8L16 14L16 10L3 10Z M21 14L8 14L8 10L2 16L8 22L8 18L21 18Z',
  // an octagonal plate with an i cut out of it: its dot and its stem
  info: 'M8 2L16 2L22 8L22 16L16 22L8 22L2 16L2 8Z M10.5 5L13.5 5L13.5 8L10.5 8Z M10.5 10L13.5 10L13.5 19L10.5 19Z',
  // a flat check mark
  tick: 'M2 12L5 9L9 13L19 3L22 6L9 19Z',
} as const

export function Icon({ name, size = 18, className = '' }: { name: keyof typeof PATHS; size?: number; className?: string }) {
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" data-icon={name}>
      <path d={PATHS[name]} fill="currentColor" fillRule="evenodd" />
    </svg>
  )
}
