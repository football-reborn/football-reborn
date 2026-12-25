// The competition label: every match of the game names its competition and round on one label, filled in the colour of its kind: a
// league's division in sand, a national cup (a league's own cup) in sodium amber, an international cup (Calix Victorum, Calix
// Bellatorum) in sky blue, a friendly in the quiet raised fill. A flat glyph per kind leads the label, so the kind never rests on
// the colour alone (§12.6).
import type { CompetitionKind, CompetitionTag } from './competition-tag.ts'

export { competitionTag, cupKind, cupTag, friendlyTag, leagueTag, type CompetitionKind, type CompetitionTag } from './competition-tag.ts'

/** Each kind's glyph: flat polygons in a 12-unit box (P8). */
const GLYPH: Record<CompetitionKind, string[]> = {
  league: ['1,2 11,2 11,4 1,4', '1,5 11,5 11,7 1,7', '1,8 11,8 11,10 1,10'],
  national: ['1,1 11,1 9,7 3,7', '5,7 7,7 7,9 5,9', '3,9 9,9 9,11 3,11'],
  international: ['6,0 12,6 6,12 0,6'],
  friendly: ['1,5 11,5 11,7 1,7'],
}

export function CompetitionLabel({ tag, className = '', testId = 'comp-label' }: { tag: CompetitionTag; className?: string; testId?: string }) {
  return (
    <span className={`comp-label comp-${tag.kind} ${className}`} data-testid={testId} data-kind={tag.kind}>
      <svg className="comp-glyph" width="10" height="10" viewBox="0 0 12 12" aria-hidden="true" fill="currentColor">
        {GLYPH[tag.kind].map((p) => <polygon key={p} points={p} />)}
      </svg>
      <span data-testid="comp-name">{tag.name}</span>
      {tag.round && <span className="comp-sep" aria-hidden="true"> · </span>}
      {tag.round && <span className="comp-round" data-testid="comp-round">{tag.round}</span>}
    </span>
  )
}
