// Structural check for docs/world-model.md, plus WM citations in the published documents.
//   node scripts/check-world-model.ts [--citing <file or folder>]... [path]
// Every rule is a `### WM-n: <title>` heading followed by Value / Unit / Mechanic / Used by /
// Rationale lines. The check fails when an ID repeats or breaks the ascending order, a field is
// missing or empty, a Value carries no number, the document contains an undecided marker (each line is reported,
// and an `**Open O-n:**` line names its open decision), or a mechanic the world model requires has no rule.
// Without a path argument it also fails when docs/runtime-design.md, DECISIONS.md, PRINCIPLES.md or architecture.md
// cites a WM-n (alone or inside a WM-a…WM-b range) that docs/world-model.md does not define. --citing also checks
// the WM citations of a file, or of every .md directly in a folder; a path that does not exist fails.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Mechanic keys the world model's required rules must cover.
export const REQUIRED_MECHANICS = [
  // clone instantiation and ageing
  'inheritance', 'potential', 'age-curve', 'growth', 'decline', 'visible-categories', 'youth-uncertainty',
  // season-1 world and draft (by role since DEC-64)
  'pool-size', 'pool-age-mix', 'pool-stature-weights', 'draft-by-role', 'squad-quota', 'free-agency',
  'band-club-strength-spread',
  // match simulation
  'formations', 'proficiency', 'auto-lineup', 'phase-strength', 'goal-rate', 'home-advantage',
  'scorer-weights', 'injury-model', 'performance-rating', 'ai-rotation', 'in-match-fatigue', 'condition',
  // season loop
  'fixtures', 'tie-breakers', 'injury-recovery', 'match-experience', 'development',
  // balance bands
  'band-goals', 'band-results-split', 'band-nil-nil', 'band-champion-points', 'band-last-points',
  'band-spearman', 'band-injuries', 'band-ratings',
  // season rollover
  'retirement', 'regeneration-cooldown', 'youth-intake', 'academy-eligibility', 'youth-draft', 'band-drift',
  'band-development', 'band-veteran-workload', 'band-fatigue-cost',
  // finance, contracts, revenues, market value
  'currency', 'budgets', 'squad-size', 'contracts', 'wages', 'season-1-contracts', 'academy-contracts',
  'release-cost', 'contract-expiry', 'negative-budget', 'media-rights', 'tickets', 'running-costs',
  'heritage', 'popularity', 'stadium-capacity', 'valuation', 'market-value',
  // negotiation engine
  'transfer-windows', 'negotiation', 'fee-negotiation', 'reservation-price', 'transfer-list',
  'personal-terms', 'renewals', 'offer-acceptance',
  // AI-to-AI market, news feed, market bands
  'ai-finance', 'ai-market', 'ai-transfers', 'ai-bids', 'ai-renewals', 'ai-recovery', 'transfer-news',
  'harness-user-policy', 'band-talent-concentration', 'band-thirty-season-match', 'band-thirty-season-spread',
  'band-wage-revenue', 'band-market-activity', 'band-budgets', 'band-popularity', 'band-market-value',
  'band-contracts',
  // sliders
  'sliders', 'slider-costs', 'ai-sliders', 'band-slider-dominance',
  // four-league world: divisions, cups, promotion and relegation, the career without a club
  'world-areas', 'world-generator', 'world-draft', 'promotion-relegation', 'world-exits', 'entry-draft',
  'division-finance', 'division-economy', 'cups', 'midweek-recovery', 'cup-prize-money', 'sacking', 'job-offers',
  'career-without-club', 'cup-calendar', 'band-dna-occupancy', 'band-division', 'band-promotion', 'band-cups',
  'band-congestion', 'band-division-economy',
  // the clones' own identity: name, generation, shirt number, the record of a retired clone, its farewell
  'clone-name', 'clone-generation', 'shirt-number', 'clone-record', 'farewell-article', 'band-clone-identity',
  // the match chain: zones, contests, the lean, chances, clone form, stops and substitutions, and their bands
  'match-zones', 'match-contest', 'match-action', 'match-lean', 'match-matchup', 'match-chance', 'match-tempo', 'match-restart',
  'clone-form', 'condition-by-minute', 'match-stops', 'substitutions', 'ai-substitutions',
  'band-chain-reference', 'band-tactics', 'band-rating-signal', 'band-substitution-gain', 'band-match-shape',
  // the chain reopened (DEC-41, DEC-45, DEC-46, DEC-47): fouls, cards and set pieces, the ball out of play, offside,
  // long shots, match injuries, suspensions, the bench, added time, and their bands
  'match-fouls', 'match-cards', 'match-free-kicks', 'match-penalties', 'match-set-pieces', 'set-piece-takers',
  'match-throw-ins', 'match-goal-line', 'match-offside', 'long-shots', 'match-injuries', 'suspensions', 'match-bench',
  'added-time', 'band-scorer-lines', 'band-restarts',
  // DEC-49: headers from open play, the booked clone's restraint, the emergency signing of a club that cannot field 11
  'open-play-headers', 'booked-restraint', 'emergency-signing',
  // shots off the post or the bar, and their band
  'match-woodwork', 'band-woodwork',
  // goal kicks long or short by the goalkeeper's distribution
  'match-goal-kicks',
  // the legend's prime and longevity in its clone, a veteran's experience, the step a long injury leaves
  'legend-prime', 'legend-longevity', 'veteran-experience', 'injury-step',
  // a role for every sub-attribute: versatility, a position learned, the captain, the first matches at a club, the keeper's ball in play
  'versatility', 'role-learning', 'captain', 'adaptability', 'keeper-distribution',
  // a ball off the post or the bar back in play, and its band
  'match-woodwork-rebound', 'band-woodwork-rebound',
  // the score in the contest and in the chance, and the bands of scorelines, the shape of results and the scorers
  'match-score-contest', 'match-score-chance', 'band-scorelines', 'band-result-shape', 'band-scorers',
  // freshness in the shooter's choice and the finish
  'match-freshness',
  // the composites, where the clone in control plays the ball, pressure, passing style, the play against a press, the cause of a lost ball
  'match-composites', 'match-pass-direction', 'match-pressure', 'passing-style', 'press-response', 'match-loss-cause',
  // a clone's class on the pitch, for who is caught offside, throws in and takes a set piece
  'play-class',
  // the match's passes and take-ons, and their band
  'match-passes', 'match-take-ons', 'band-match-statistics',
  // the coach clones' draw at New Career, their retirement, their replacement and the benches, and their bands
  'coach-draw', 'coach-retirement', 'coach-replacement', 'band-coaches',
  // the coaches' developing and motivating, his formation, his day and his young players, and their band
  'coach-attributes', 'coach-formation', 'coach-day', 'coach-development', 'band-coach-attributes',
  // a club's adaptation to its manager
  'coach-adaptation',
  // a club's familiarity with each formation
  'formation-familiarity',
  // the user's manager, the clone of the coach he chooses
  'user-manager',
  // the boards' objectives, confidence, sackings and review, the coaches' reputation, the empty bench, the news, and their band
  'board-objectives', 'board-confidence', 'board-sacking', 'board-review', 'coach-reputation', 'empty-bench', 'board-news', 'band-boards',
]

const FIELDS = ['Value', 'Unit', 'Mechanic', 'Used by', 'Rationale'] as const
const UNDECIDED = /\b(TBD|TBC|TODO|FIXME)\b|\?\?|to be (decided|defined|determined)/i

export function checkWorldModel(src: string): string[] {
  const errors: string[] = []
  src.split('\n').forEach((l, i) => { if (UNDECIDED.test(l)) errors.push(`line ${i + 1}: undecided marker${/Open O-\d+/.test(l) ? ` (${/Open O-\d+/.exec(l)![0]})` : ''}`) })

  const heads = [...src.matchAll(/^### WM-(\d+): (.+)$/gm)]
  if (heads.length === 0) errors.push('no WM rules found')
  const covered = new Set<string>()
  let prev = 0
  const seen = new Set<number>()
  for (const h of heads) {
    const id = Number(h[1])
    const label = `WM-${id}`
    if (seen.has(id)) errors.push(`${label}: duplicate ID`)
    else if (id <= prev) errors.push(`${label}: ID out of ascending order after WM-${prev}`)
    seen.add(id)
    prev = Math.max(prev, id)

    const start = (h.index ?? 0) + h[0].length
    const nextHead = src.slice(start).search(/^#{2,3} /m)
    const body = nextHead < 0 ? src.slice(start) : src.slice(start, start + nextHead)
    const values: Record<string, string> = {}
    for (const f of FIELDS) {
      const m = new RegExp(`^- \\*\\*${f}:\\*\\* *(.*)$`, 'm').exec(body)
      if (!m || !m[1].trim()) errors.push(`${label}: missing or empty ${f}`)
      else values[f] = m[1].trim()
    }
    const valueBlock = body.slice(body.indexOf('**Value:**'), body.indexOf('**Unit:**'))
    if (values.Value !== undefined && !/\d/.test(valueBlock)) errors.push(`${label}: Value carries no number`)
    if (values.Mechanic && /\d/.test(valueBlock)) {
      for (const k of values.Mechanic.split(',').map((s) => s.trim().replace(/`/g, ''))) covered.add(k)
    }
  }
  for (const k of REQUIRED_MECHANICS) if (!covered.has(k)) errors.push(`mechanic "${k}" has no WM rule with a number`)
  return errors
}

// Published documents whose WM citations must resolve to a rule of docs/world-model.md.
export const CITING_FILES = ['docs/runtime-design.md', 'DECISIONS.md', 'PRINCIPLES.md', 'architecture.md']

export function definedRuleIds(src: string): Set<number> {
  return new Set([...src.matchAll(/^### WM-(\d+): /gm)].map((m) => Number(m[1])))
}

export function checkCitations(defined: Set<number>, name: string, src: string): string[] {
  const errors: string[] = []
  const lines = src.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const cited = new Set<number>()
    for (const m of lines[i].matchAll(/WM-(\d+)/g)) cited.add(Number(m[1]))
    for (const m of lines[i].matchAll(/WM-(\d+)\s*(?:…|\.\.\.)\s*WM-(\d+)/g)) {
      const lo = Number(m[1])
      const hi = Number(m[2])
      if (hi < lo) errors.push(`${name}:${i + 1}: range WM-${lo}…WM-${hi} runs backwards`)
      for (let id = lo + 1; id < hi; id++) cited.add(id)
    }
    for (const id of [...cited].sort((a, b) => a - b)) {
      if (!defined.has(id)) errors.push(`${name}:${i + 1}: WM-${id} is not defined in docs/world-model.md`)
    }
  }
  return errors
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const citingArgs: string[] = []
  let givenPath: string | undefined
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--citing') {
      const value = args[++i]
      if (!value) { console.error('FAIL --citing needs a file or folder'); process.exit(1) }
      citingArgs.push(value)
    } else if (givenPath === undefined) givenPath = args[i]
    else { console.error(`FAIL unknown argument ${args[i]}`); process.exit(1) }
  }
  const file = givenPath === undefined ? path.join(root, 'docs/world-model.md') : path.resolve(givenPath)
  if (!fs.existsSync(file)) {
    console.error(`FAIL ${path.relative(root, file)} does not exist`)
    process.exit(1)
  }
  const src = fs.readFileSync(file, 'utf8')
  const errors = checkWorldModel(src)
  let citing = 0
  const defined = definedRuleIds(src)
  const citingFiles: string[] = []
  if (givenPath === undefined) citingFiles.push(...CITING_FILES.map((rel) => path.join(root, rel)))
  for (const arg of citingArgs) {
    const abs = path.resolve(arg)
    if (!fs.existsSync(abs)) { errors.push(`${arg} does not exist`); continue }
    if (fs.statSync(abs).isDirectory()) {
      for (const e of fs.readdirSync(abs, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name).sort()) {
        citingFiles.push(path.join(abs, e))
      }
    } else citingFiles.push(abs)
  }
  const seen = new Set<string>()
  for (const abs of citingFiles) {
    if (seen.has(abs) || !fs.existsSync(abs)) continue
    seen.add(abs)
    citing++
    const name = path.relative(root, abs).split(path.sep).join('/')
    errors.push(...checkCitations(defined, name, fs.readFileSync(abs, 'utf8')))
  }
  for (const e of errors) console.error(`FAIL ${e}`)
  const n = [...src.matchAll(/^### WM-\d+: /gm)].length
  console.log(`${errors.length === 0 ? 'OK' : 'FAILED'} — ${n} WM rules, ${REQUIRED_MECHANICS.length} mechanics required, ${citing} citing files checked, ${errors.length} errors`)
  process.exit(errors.length === 0 ? 0 : 1)
}
