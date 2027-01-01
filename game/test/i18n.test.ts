// The English catalogue (DEC-8): every key the screens name exists, every rejection, protocol reason, phase and decision has copy,
// read from the engine's and the protocol's TypeScript, and no JSX holds literal text. Also t's interpolation and plurals, the
// money and star formats and the display calendar.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'

import { wrap } from '../src/components/terminal.ts'
import { COMMENTARY_EN } from '../src/i18n/commentary.en.ts'
import { en } from '../src/i18n/en.ts'
import { LOCAL_EN } from '../src/i18n/local-almanac.ts'
import { SAVE_ERROR_REASONS } from '../src/worker/protocol.ts'
import { formatDate, formatMoney, formatStamp, formatStars, matchdayDate, summerDayDate, t } from '../src/i18n/t.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
// the catalogue t reads: en.ts and the local almanac's copy
const keys = new Set([...Object.keys(en), ...Object.keys(LOCAL_EN)])
const has = (key: string) => keys.has(key) || (keys.has(`${key}.one`) && keys.has(`${key}.other`))

const parse = (rel: string) => ts.createSourceFile(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8'), ts.ScriptTarget.Latest, true,
  rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
function walk(node: ts.Node, visit: (n: ts.Node) => void): void { visit(node); node.forEachChild((c) => walk(c, visit)) }
const files = (dir: string): string[] => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : [])
const UI = ['app', 'components', 'screens', 'stores', 'i18n'].flatMap((d) => files(`game/src/${d}`)).concat('game/src/main.tsx')

/** The string literals of the union type alias `name` in `rel`. */
function unionOf(rel: string, name: string): string[] {
  const out: string[] = []
  walk(parse(rel), (n) => {
    if (ts.isTypeAliasDeclaration(n) && n.name.text === name) walk(n.type, (m) => { if (ts.isStringLiteral(m)) out.push(m.text) })
  })
  assert.ok(out.length > 0, `${rel}: no union ${name}`)
  return out
}
/** The literals of property `prop` across the members of the type `name` (an interface, a class or a union of object types). */
function propertyOf(rel: string, name: string, prop: string): string[] {
  const out: string[] = []
  walk(parse(rel), (n) => {
    if ((ts.isTypeAliasDeclaration(n) || ts.isInterfaceDeclaration(n) || ts.isClassDeclaration(n)) && n.name?.text === name) {
      walk(n, (m) => {
        if ((ts.isPropertySignature(m) || ts.isPropertyDeclaration(m)) && m.name.getText() === prop && m.type) walk(m.type, (l) => { if (ts.isStringLiteral(l)) out.push(l.text) })
      })
    }
  })
  assert.ok(out.length > 0, `${rel}: no ${name}.${prop}`)
  return out
}

test('every key the UI names in t() exists, and every key prefix of a built key matches one', () => {
  const missing: string[] = []
  for (const rel of UI) {
    walk(parse(rel), (n) => {
      if (!ts.isCallExpression(n) || n.expression.getText() !== 't' || n.arguments.length === 0) return
      const arg = ts.isAsExpression(n.arguments[0]) ? n.arguments[0].expression : n.arguments[0]
      if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) { if (!has(arg.text)) missing.push(`${rel}: ${arg.text}`) }
      else if (ts.isTemplateExpression(arg)) {
        if (![...keys].some((k) => k.startsWith(arg.head.text))) missing.push(`${rel}: ${arg.head.text}…`)
      } else if (ts.isConditionalExpression(arg)) {
        for (const side of [arg.whenTrue, arg.whenFalse]) if (ts.isStringLiteral(side) && !has(side.text)) missing.push(`${rel}: ${side.text}`)
      }
    })
  }
  assert.deepEqual(missing, [])
})

test('every RejectionCode, CareerError, QueryRejectionCode and host rejection has copy', () => {
  const codes = [
    ...unionOf('packages/engine/src/types.ts', 'RejectionCode'),
    ...unionOf('packages/engine/src/types.ts', 'CareerError'),
    ...unionOf('packages/engine/src/views.ts', 'QueryRejectionCode'),
  ]
  walk(parse('game/src/worker/host.ts'), (n) => {
    if (ts.isCallExpression(n) && n.expression.getText() === 'rejected' && n.arguments[1] && ts.isStringLiteral(n.arguments[1])) codes.push(n.arguments[1].text)
  })
  assert.deepEqual([...new Set(codes)].filter((c) => !has(`rejection.${c}`)), [])
})

test('every protocol, pack, engine-fault and busy reason has copy', () => {
  const reasons: string[] = []
  walk(parse('game/src/worker/decode.ts'), (n) => {
    if (ts.isCallExpression(n) && n.expression.getText() === 'fail' && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) reasons.push(`protocol.${n.arguments[0].text}`)
  })
  for (const rel of ['game/src/worker/host.ts', 'game/src/worker/pack-loader.ts']) {
    walk(parse(rel), (n) => {
      if (!ts.isObjectLiteralExpression(n)) return
      const lit = (p: string) => n.properties.find((q): q is ts.PropertyAssignment => ts.isPropertyAssignment(q) && q.name.getText() === p && ts.isStringLiteral(q.initializer))
      const code = lit('code'), reason = lit('reason')
      if (code && reason && code.initializer.getText() !== "'rejected'") reasons.push(`${(code.initializer as ts.StringLiteral).text}.${(reason.initializer as ts.StringLiteral).text}`)
    })
  }
  for (const r of propertyOf('game/src/worker/pack-loader.ts', 'PackLoadError', 'reason')) reasons.push(`pack.${r}`)
  for (const r of SAVE_ERROR_REASONS) reasons.push(`save.${r}`)
  assert.ok(reasons.includes('protocol.version') && reasons.includes('busy.simulating'), reasons.join(' '))
  assert.deepEqual([...new Set(reasons)].filter((r) => !has(r)), [])
})

test('every phase and decision kind has copy', () => {
  const phases = propertyOf('packages/engine/src/views.ts', 'PhaseView', 'name')
  const decisions = propertyOf('packages/engine/src/types.ts', 'Decision', 'kind')
  assert.deepEqual([...phases.map((p) => `phase.${p}`), ...decisions.map((d) => `decision.${d}`)].filter((k) => !has(k)), [])
})

test('no JSX element holds literal text, and no text attribute is a literal', () => {
  const found: string[] = []
  for (const rel of UI.filter((f) => f.endsWith('.tsx'))) {
    walk(parse(rel), (n) => {
      if (ts.isJsxText(n) && /\p{L}/u.test(n.text)) found.push(`${rel}: "${n.text.trim()}"`)
      if (ts.isJsxAttribute(n) && ['aria-label', 'title', 'alt', 'placeholder'].includes(n.name.getText()) && n.initializer && ts.isStringLiteral(n.initializer)
        && /\p{L}/u.test(n.initializer.text)) found.push(`${rel}: ${n.name.getText()}="${n.initializer.text}"`)
    })
  }
  assert.deepEqual(found, [])
})

test('t() fills each {name}, picks .one or .other by count, and throws on a key with no copy', () => {
  assert.equal(t('coach.choose', { name: 'Di Rocco' }), 'Choose Di Rocco')
  assert.equal(t('home.decisions-count', { count: 1 }), '1 waiting')
  assert.equal(t('home.decisions-count', { count: 3 }), '3 waiting')
  assert.equal(t('division.0', { league: 'Maris Nostri' }), 'Liga Prima Maris Nostri')
  assert.throws(() => t('no.such.key' as never))
})

test('formatMoney gives x.xM from a million and nk under it (the credits glyph is drawn beside it); formatStars gives seven glyphs and a label', () => {
  assert.equal(formatMoney(4200), '4.2M')
  assert.equal(formatMoney(850), '850k')
  assert.equal(formatMoney(-1500), '−1.5M')   // a negative amount reads the minus sign, as "−₵1.5M" beside the glyph
  assert.deepEqual(formatStars(3.5), { text: '★★★⯪☆☆☆', label: '3.5 of 7 stars' })
  assert.equal([...formatStars(7).text].length, 7)
  assert.equal([...formatStars(0.5).text].length, 7)
})

test('the display calendar: matchday 1 of season 1 is Sunday 30 August 7863, summer day 1 eleven weeks before', () => {
  assert.equal(formatDate(matchdayDate(1, 1)), 'Sunday 30 August 7863')
  assert.equal(formatStamp(matchdayDate(1, 1)), 'SUN 30 AUG 7863')
  assert.equal(formatDate(summerDayDate(1, 1)), 'Sunday 14 June 7863')
  assert.equal(formatDate(summerDayDate(1, 21)), 'Wednesday 26 August 7863')
  // two weeks off after matchday 19
  assert.equal(matchdayDate(1, 20).getTime() - matchdayDate(1, 19).getTime(), 21 * 86_400_000)
})

// runtime-design §12.9: the news templates, news.<kind>[.<case>][.standfirst].<n> with n from 1
const TEMPLATE = /^(news\.[a-z-]+(?:\.[a-z-]+)*?)\.(\d+)$/
const templates = new Map<string, string[]>()
for (const [k, v] of Object.entries(en)) {
  const m = TEMPLATE.exec(k)
  if (m) templates.set(m[1], [...(templates.get(m[1]) ?? []), v])
}
const placeholders = (text: string): string => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join(',')

test('every news kind and case has at least 3 variants, numbered from 1, and every case that can lead has a standfirst but the user\'s result and the window\'s opening, whose headline says it all', () => {
  const cases = [
    ...['win', 'draw', 'loss', 'big-win', 'big-loss'].map((c) => `user-match.${c}`), 'title', 'draft-open', 'window-open', 'window-close', 'contracts-ending',
    ...['purchase', 'free-agent', 'renewal', 'release', 'expiry', 'upkeep', 'discard'].map((c) => `transfer.${c}`),
    ...['match', 'training', 'long'].map((c) => `injury.${c}`), 'stars.up', 'stars.down', 'youth-pick', 'retired.honours', 'retired.plain',
    ...['season-goals', 'career-goals', 'biggest-win', 'unbeaten-run', 'record-fee', 'points'].map((c) => `record.${c}`),
    ...['palmares', 'origin'].map((c) => `legend.${c}`), 'champion', 'job-offer', 'user-sacked', 'sponsor.renewal', 'sponsor.new',
    'manager-retired.honours', 'manager-retired.plain',
  ]
  const leads = ['title', 'draft-open', 'window-close', 'transfer.purchase', 'transfer.free-agent', 'record.record-fee', 'champion', 'user-sacked',
    'manager-retired.honours', 'manager-retired.plain']
  const short = [...cases, ...leads.map((l) => `${l}.standfirst`)].filter((c) => (templates.get(`news.${c}`)?.length ?? 0) < 3)
  assert.deepEqual(short, [])
  // the user's result and the window's opening lead with their headline alone; a standfirst there restated it
  const bare = [...['win', 'draw', 'loss', 'big-win', 'big-loss'].map((c) => `user-match.${c}`), 'window-open']
  assert.deepEqual(bare.filter((c) => templates.has(`news.${c}.standfirst`)), [])
  for (const [base, list] of templates) {
    for (let n = 1; n <= list.length; n++) assert.ok(`${base}.${n}` in en, `${base}.${n}`)
  }
})

test('the variants of a news case carry the same placeholders', () => {
  const uneven = [...templates].filter(([, list]) => new Set(list.map(placeholders)).size > 1).map(([base, list]) => `${base}: ${list.map(placeholders).join(' | ')}`)
  assert.deepEqual(uneven, [])
})

test('no news copy holds a gendered pronoun, or says whether a fact is documented or drawn', () => {
  const news = Object.entries(en).filter(([k]) => k.startsWith('news.'))
  assert.deepEqual(news.filter(([, v]) => /\b(he|she|him|his|her|hers)\b/i.test(v)).map(([k]) => k), [])
  // the result word "drawn" is a match result, not a fact described as invented
  const facts = news.filter(([k]) => k !== 'news.result-word.drawn')
  assert.deepEqual(facts.filter(([, v]) => /\b(documented|invented|drawn|generated|made up|fictional|sourced)\b/i.test(v)).map(([k]) => k), [])
})

// a club's name takes a singular verb. The word after a club's placeholder, or after its ", who" or ", which" and an adverb
// ("only"), is its verb unless it is a preposition, a conjunction, a modal, a past form, an adverb, an article or a noun the name
// heads ("{team} substitution"), and a verb in the present ends in s but not in ss (buys, is, passes; never pass). A placeholder
// after another club's "and" is part of a compound subject, whose verb is plural ("{club} and {opponent} draw"); one after an
// article qualifies the noun that follows ("the {opp} net"). The commentary's clubs are {team} and {opp} ({from} is a lane there).
const CLUB_SLOTS = 'club|to|from|buyer|seller|home|away|winner|opponent|side'
const COMMENTARY_SLOTS = 'team|opp'
const ADVERBS = 'only|just|still|also|never|always|again|now'
const NOT_A_VERB = new Set(['to', 'for', 'on', 'in', 'with', 'as', 'at', 'of', 'from', 'and', 'out', 'over', 'by', 'within', 'into', 'against',
  'through', 'will', 'can', 'cannot', 'could', 'would', 'may', 'must', 'should', 'found', 'left', 'won', 'lost', 'paid', 'was', 'the', 'a', 'an',
  'back', 'ahead', 'away', 'substitution', ...ADVERBS.split('|')])
function pluralAfterClub(line: string, slots = CLUB_SLOTS): string[] {
  const out: string[] = []
  const compound = new RegExp(`\\{(?:${slots})\\} and $`)
  for (const m of line.matchAll(new RegExp(`\\{(?:${slots})\\}(?=(?:,? (?:who|which))?(?: (?:${ADVERBS}))* ([a-z]+(?:-[a-z]+)*)\\b)`, 'g'))) {
    const word = m[1], before = line.slice(0, m.index)
    if (compound.test(before) || /\b(?:the|a|an) $/i.test(before) || NOT_A_VERB.has(word)) continue
    if ((word.endsWith('s') && !word.endsWith('ss')) || word.endsWith('ed')) continue
    out.push(word)
  }
  return out
}

test('the check finds a plural verb after a club placeholder and passes the singular, a compound subject and a preposition', () => {
  assert.deepEqual(pluralAfterClub('{to} buy {name} from {from} for {fee}.'), ['buy'])
  assert.deepEqual(pluralAfterClub('{opponent} outscores {club}, who lose {score}.'), ['lose'])
  assert.deepEqual(pluralAfterClub('{club} are back above −Cr 10.0M'), ['are'])
  assert.deepEqual(pluralAfterClub('{to} buys {name} from {from} for {fee}.'), [])
  assert.deepEqual(pluralAfterClub('{club} and {opponent} draw {score}.'), [])
  assert.deepEqual(pluralAfterClub('{from} will sell {name} to {to} {when} for {fee}.'), [])
})

test('the check reads the commentary\'s {team} and {opp}: a plural verb fails, an object, an article and a heading pass', () => {
  const c = (line: string) => pluralAfterClub(line, COMMENTARY_SLOTS)
  assert.deepEqual(c('GOAL! {team} take the lead: {name} scores.'), ['take'])
  assert.deepEqual(c('{name} goes off and {team} play with one fewer.'), ['play'])
  assert.deepEqual(c("{opp} only half-clear {name}'s delivery."), ['half-clear'])
  assert.deepEqual(c('{team} pin {opp} back in their area.'), ['pin'])
  assert.deepEqual(c('Second yellow for {name}: {team} are down a man.'), ['are'])
  assert.deepEqual(c('{team} pass it around in midfield with {name}.'), ['pass'])
  assert.deepEqual(c('GOAL! {team} takes the lead: {name} scores.'), [])
  assert.deepEqual(c("{opp} only half-clears {name}'s delivery."), [])
  assert.deepEqual(c('{team} passes it around in midfield with {name}.'), [])
  assert.deepEqual(c('GOAL! {name} gives {team} the lead once more.'), [])
  assert.deepEqual(c("GOAL! An own goal: {name}'s shot is turned into the {opp} net."), [])
  assert.deepEqual(c('{team} substitution: {name} on, {other} off.'), [])
  assert.deepEqual(c('GOAL! {team} again: {name}.'), [])
  assert.deepEqual(c('{name} crosses {from}, nobody gets there.'), [])
})

test('no line of the catalogue puts a plural verb after a club placeholder', () => {
  const plural = Object.entries(en).flatMap(([k, v]) => pluralAfterClub(v).map((w) => `${k}: ${w} in "${v}"`))
  assert.deepEqual(plural, [])
})

test('no line of the match commentary puts a plural verb or pronoun on {team} or {opp}, in the game or in docs/', () => {
  const docs = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/match-commentary.en.json'), 'utf8')) as Record<string, string[]>
  for (const [source, catalogue] of [['commentary.en.ts', COMMENTARY_EN], ['match-commentary.en.json', docs]] as const) {
    const lines = Object.entries(catalogue).flatMap(([k, vs]) => vs.map((v) => [k, v] as const))
    assert.deepEqual(lines.flatMap(([k, v]) => pluralAfterClub(v, COMMENTARY_SLOTS).map((w) => `${source} ${k}: ${w} in "${v}"`)), [])
    assert.deepEqual(lines.filter(([, v]) => /\{(?:team|opp)\}/.test(v) && /\b(?:they|them|their|theirs|themselves)\b/i.test(v)).map(([k, v]) => `${source} ${k}: "${v}"`), [])
  }
})

test('the pre-match heads its missing players Unavailable and says No one injured or suspended when none is missing', () => {
  assert.equal(en['prematch.out'], 'Unavailable')
  assert.equal(en['prematch.out-none'], 'No one injured or suspended')
})

test('every story of the catalogue fits the terminal\'s four story lines, so no line is cut', () => {
  const stories = Object.entries(en).filter(([k]) => /(^|\.)story(\.|$)/.test(k))
  assert.ok(stories.length >= 6)
  for (const [k, v] of stories) assert.ok(wrap(String(v)).length <= 4, `${k}: ${wrap(String(v)).join(' | ')}`)
})

// a count of one takes the singular noun. A placeholder followed by a plural noun, straight after it or after one word ("{count}
// more deals", "{value} league matches"), is a count the copy pluralises, so the copy is the `.other` form of a pair that t picks
// by `count`. Two allowlists hold the placeholders the check passes: NOT_A_COUNT by name in every copy, and NEVER_ONE in the copies
// named, each a count that cannot be 1 where that copy is written.
const PLURAL_NOUNS = ['seasons', 'matches', 'matchdays', 'goals', 'starts', 'apps', 'clones', 'clubs', 'days', 'weeks', 'months', 'years',
  'minutes', 'points', 'stars', 'leagues', 'divisions', 'regions', 'players', 'coaches', 'goalkeepers', 'defenders', 'midfielders',
  'forwards', 'prospects', 'trophies', 'titles', 'offers', 'bids', 'deals', 'results', 'rounds', 'seats', 'times', 'answers',
  'negotiations', 'substitutions', 'decisions', 'picks', 'caps', 'assists', 'wins', 'draws', 'losses', 'cards', 'games', 'transfers']
const COUNTED = new RegExp(`\\{(\\w+)\\}(?: [a-z]+)? (?:${PLURAL_NOUNS.join('|')})\\b`, 'g')
const NOT_A_COUNT = new Set([
  'club',       // a club's name: "{club} wins", "{club} offers"
  'name',       // a clone's name: "{name} gains stars"
  'division',   // a division's name: "{division} offers you its bench"
  'matchday',   // the matchday's number: "Matchday {matchday} results"
  'redraw',     // the New draw key: "{redraw} draws again"
  'auto',       // the Auto-pick key: "{auto} picks the lineup"
])
const NEVER_ONE: [RegExp, string][] = [
  [/^size\.row$/, 'leagues'],                                   // a world of 2, 3 or 4 leagues (WM-248)
  [/^size\.clubs$/, 'clubs'],                                   // a size's clubs, 20 a league
  [/^size\.leagues-hint$/, 'count'],                            // the size's leagues, 2 to 4
  [/^friendlies\.in-days$/, 'days'],                            // FriendliesCard.tsx gives today and tomorrow their own copy
  [/^result\.attendance$/, 'capacity'],                         // WM-105 rounds a capacity to the nearest 100 seats
  [/^news\.title\.standfirst\.\d$/, 'points'],                  // a title won with matchdays to play holds more than 3 points
  [/^news\.draft-open\./, 'count'],                             // the draft's seven rounds (WM-16)
  [/^news\.record\.season-goals\.\d$/, 'value'],                // above a top scorer's best, which is 1 or more
  [/^news\.record\.career-goals\.\d$/, 'value'],                // a multiple of 50 (PRESS.careerGoalsStep)
  [/^news\.record\.biggest-win\.\d$/, 'value'],                 // a margin of 4 or more (PRESS.bigWin)
  [/^news\.record\.unbeaten-run\.\d$/, 'value'],                // 10 matches or more (PRESS.unbeatenFrom)
  [/^news\.record\.points\.\d$/, 'value'],                      // a champion's points, as news.champion
  [/^news\.champion\./, 'points'],                              // a champion holds at least its division's mean, 2 a match or more
  [/^news\.transfer\.bidders$/, 'count'],                       // news-page.ts writes it for two bidders or more
  [/^deal\.sale-bids$/, 'count'],                               // DealFacts.tsx writes it for two bids or more
  [/^deal\.answers-left$/, 'count'],                            // DealFacts.tsx gives 0 and 1 their own copy
  [/^talks\.many(-agreed)?$/, 'count'],                         // talksLine (offer.ts) gives 1 its own copy, talks.one
  [/^negotiations\.talking-count$/, 'count'],                   // WM-97: Market.tsx writes it for two clubs or more
  [/^(card\.offer-reason|rejection)\.negotiation-limit$/, 'max'], // OPEN_NEGOTIATIONS_MAX, 12
  [/^almanac\.count\.some\.(players|coaches|clones)$/, 'total'], // Almanac.tsx's Count writes it when fewer than the total show, so 2 or more
]
/** The placeholders of `text` followed by a plural noun that `key`'s copy may not hold. */
function pluralCounts(key: string, text: string): string[] {
  if (key.endsWith('.other')) return []
  return [...text.matchAll(COUNTED)].map((m) => m[1])
    .filter((p) => !NOT_A_COUNT.has(p) && !NEVER_ONE.some(([k, q]) => q === p && k.test(key)))
}

test('the check finds a count before a plural noun and passes the .other form, a name and a count that is never 1', () => {
  assert.deepEqual(pluralCounts('almanac.totals-text', '{seasons} seasons, {starts} starts, {goals} goals'), ['seasons', 'starts', 'goals'])
  assert.deepEqual(pluralCounts('transfers.more', 'Show {count} more deals, {left} not shown'), ['count'])
  assert.deepEqual(pluralCounts('transfers.more.other', 'Show {count} more deals, {left} not shown'), [])
  assert.deepEqual(pluralCounts('news.user-match.win.2', '{club} wins {score} against {opponent}.'), [])
  assert.deepEqual(pluralCounts('talks.many', '{count} other clubs are in talks for him.'), [])
  assert.deepEqual(pluralCounts('prematch.place', '{position}. · {points} pts'), [])
})

test('no copy t() reads puts a count before a plural noun outside the .other form of a pair, and every allowlisted copy exists', () => {
  const catalogue: Record<string, string> = { ...en, ...LOCAL_EN }
  const found = Object.entries(catalogue).flatMap(([k, v]) => pluralCounts(k, v).map((p) => `${k}: {${p}} in "${v}"`))
  assert.deepEqual(found, [])
  assert.deepEqual(NEVER_ONE.filter(([k, p]) => !Object.entries(catalogue).some(([key, v]) => k.test(key) && v.includes(`{${p}}`))).map(([k]) => String(k)), [])
})

test('a retired clone\'s record counts one season, start and goal in the singular and two in the plural', () => {
  assert.equal(t('almanac.seasons-count', { count: 1 }), '1 season')
  assert.equal(t('almanac.seasons-count', { count: 2 }), '2 seasons')
  const totals = (n: number) => t('almanac.totals-text', {
    seasons: t('almanac.seasons-count', { count: n }), starts: t('almanac.starts-count', { count: n }), goals: t('almanac.goals-count', { count: n }),
  })
  assert.equal(totals(1), '1 season, 1 start, 1 goal')
  assert.equal(totals(2), '2 seasons, 2 starts, 2 goals')
  assert.equal(totals(0), '0 seasons, 0 starts, 0 goals')
})
