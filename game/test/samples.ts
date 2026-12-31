// The protocol's samples (runtime-design §11.4, DEC-13): one valid body per message type and, per type with fields, the
// cases the decoder refuses. protocol.test.ts and specs/adapters/protocol.ts read them; a case is `<path>=<value>` on a
// message, where the value is JSON, `absent` (the key removed), `NaN`, `Infinity`, `-Infinity`, `2^53` or `"<s>"*<n>`
// (the string repeated n times).
import type { Request } from '../src/worker/protocol.ts'

type Body = Record<string, unknown>
export type Kind = 'session' | 'command' | 'query'

const starters = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]

export const VALID: Record<Kind, Record<string, Body>> = {
  session: {
    'pack-status': { type: 'pack-status' },
    'end-career': { type: 'end-career' },
    'new-career': { type: 'new-career', clubId: 3, seed: 'g13', coachId: 4, firstName: 'Roberto', league: 0, redraws: [0, 1, 0, 0] },
    'simulate-to': { type: 'simulate-to', target: 'next-decision' },
    'coaches': { type: 'coaches', seed: 'g13b' },
    'manager-name': { type: 'manager-name', seed: 'g13b', coachId: 4, n: 2 },
    'world-draw': { type: 'world-draw', seed: 'g13b', redraws: [0, 0, 2, 0] },
    'bench': { type: 'bench', seed: 'g13d', seasons: 10 },
    'legend-career': { type: 'legend-career', dnaId: 7 },
    'world-sizes': { type: 'world-sizes', size: { areas: [0, 2], secunda: false } },
    'use-size': { type: 'use-size', size: { areas: [1, 2, 3], secunda: true } },
    'list-careers': { type: 'list-careers' },
    'resume-career': { type: 'resume-career', careerId: 'career-3' },
    'delete-career': { type: 'delete-career', careerId: 'career-12' },
    'export-career': { type: 'export-career', careerId: 'career-3' },
    'check-import': { type: 'check-import', bytes: new Uint8Array([0x1f, 0x8b, 8]) },
    'import-career': { type: 'import-career' },
    'drop-import': { type: 'drop-import' },
    'to-start': { type: 'to-start' },
    'save': { type: 'save' },
    'almanac-list': { type: 'almanac-list' },
    'almanac-officials': { type: 'almanac-officials' },
    'open-almanac': { type: 'open-almanac', file: new Blob(['{}']), name: 'almanac.json' },
    'almanac-files': { type: 'almanac-files' },
    'remove-almanac': { type: 'remove-almanac', fingerprint: `sha256:${'a'.repeat(64)}` },
    'use-almanac': { type: 'use-almanac', almanac: { kind: 'github', repo: 'pitchside-archive/amateur-league-almanac' } },   // the latest release, no branch
  },
  command: {
    'draft-pick': { type: 'draft-pick', cloneId: 5 },
    'auto-draft-pick': { type: 'auto-draft-pick' },
    'auto-complete-draft': { type: 'auto-complete-draft' },
    'redraw-squad': { type: 'redraw-squad' },
    'set-lineup': { type: 'set-lineup', lineup: { formation: '4-4-2', starters, captains: [4, 5, 6], bench: [12, 13, 14, 15, 16, 17, 18] } },
    'auto-pick-lineup': { type: 'auto-pick-lineup', rotation: true },
    'set-formation': { type: 'set-formation', formation: '3-5-2' },
    'set-tactics': { type: 'set-tactics', tactics: { tempo: 3, width: 2, pressing: 4, lineHeight: 5, passingStyle: 1, mentality: 3 } },
    'play-matchday': { type: 'play-matchday' },
    'play-cup-day': { type: 'play-cup-day' },
    'advance-window-day': { type: 'advance-window-day' },
    'play-friendly': { type: 'play-friendly' },
    'watch-friendly': { type: 'watch-friendly', index: 3 },
    'continue': { type: 'continue' },
    'draft-youth': { type: 'draft-youth', cloneId: 9 },
    'auto-draft-youth': { type: 'auto-draft-youth' },
    'accept-offer': { type: 'accept-offer', offerId: 12 },
    'decline-offer': { type: 'decline-offer', offerId: 13 },
    'choose-coach': { type: 'choose-coach', coachId: 4, firstName: 'Roberto' },
    'release-clone': { type: 'release-clone', cloneId: 21 },
    'end-loan': { type: 'end-loan', cloneId: 21 },   // WM-270, WM-87
    'set-listed': { type: 'set-listed', cloneId: 21, listed: true },
    'set-loan-listed': { type: 'set-loan-listed', cloneId: 21, listed: true },   // WM-274
    'set-not-for-sale': { type: 'set-not-for-sale', cloneId: 21, marked: true },   // WM-95
    'open-negotiation': { type: 'open-negotiation', cloneId: 30, feeK: 1500 },
    'counter': { type: 'counter', negotiationId: 2, wageK: 40, years: 3 },
    'accept': { type: 'accept', negotiationId: 2 },
    'walk-away': { type: 'walk-away', negotiationId: 2 },
    'settle-purchases': { type: 'settle-purchases', buy: [2, 3], wait: [4] },
    'answer-wait': { type: 'answer-wait', negotiationId: 2, yes: true },
    'open-match': { type: 'open-match' },
    'advance-match': { type: 'advance-match', toMinute: 60 },
    'stop-match': { type: 'stop-match' },
    'substitute': { type: 'substitute', outId: 4, inId: 15 },
    'withdraw-substitution': { type: 'withdraw-substitution', inId: 15 },
    'take-back-change': { type: 'take-back-change', cloneId: 15 },
    'set-match-lineup': { type: 'set-match-lineup', formation: '4-3-3', slots: ['GK', 'LDF', 'CDF', 'CDF', 'RDF', 'CDM', 'CMF', 'CMF', 'LFW', 'CFW', 'RFW'] },
    'finish-match': { type: 'finish-match' },
    'finish-half': { type: 'finish-half' },
    'set-takers': { type: 'set-takers', takers: { penalty: [9, 10], freeKick: [7], corner: [] } },
    'sign-emergency': { type: 'sign-emergency', cloneId: 40 },
    'auto-sign-emergency': { type: 'auto-sign-emergency' },
    'choose-forced-sale': { type: 'choose-forced-sale', cloneId: 40 },
    'delegate': { type: 'delegate', part: 'tactics', on: true },
  },
  query: {
    'clubs': { type: 'clubs' },
    'draft': { type: 'draft' },
    'draft-picks': { type: 'draft-picks' },
    'career': { type: 'career' },
    'squad': { type: 'squad', clubId: 3, sort: { key: 'age', dir: 'desc' }, filter: { role: 'D', position: 'CDF' } },
    'clone': { type: 'clone', cloneId: 5 },
    'lineup': { type: 'lineup', lineup: { formation: '4-3-3', starters, captains: [4] } },
    'slot-candidates': { type: 'slot-candidates', slotIndex: 0, formation: '4-3-3' },
    'standings': { type: 'standings', division: 0 },
    'fixtures': { type: 'fixtures', matchday: 1, division: 0 },
    'scorers': { type: 'scorers', division: 0 },
    'matchday-result': { type: 'matchday-result', matchday: 38 },
    'cup-day-result': { type: 'cup-day-result', date: 39 },
    'match-result': { type: 'match-result', division: 0, index: 0 },
    'friendly-result': { type: 'friendly-result', day: 5 },
    'market': {
      type: 'market', filter: { role: 'F', position: 'CFW', minAge: 18, maxAge: 25, clubId: null, listedOnly: true, maxValueK: 5000, maxWageK: 80 },
    },
    'negotiations': { type: 'negotiations' },
    'transfers': { type: 'transfers', window: 'summer', season: 2, clubId: 4 },
    'finances': { type: 'finances', clubId: 4 },
    'probable-lineup': { type: 'probable-lineup', clubId: 4 },
    'club-kits': { type: 'club-kits', clubId: 4 },
    'friendlies': { type: 'friendlies', clubId: 4 },
    'contracts': { type: 'contracts' },
    'loans': { type: 'loans' },   // WM-270, WM-275
    'loan-standing': { type: 'loan-standing', cloneId: 1 },   // WM-274, WM-275
    'season-summary': { type: 'season-summary' },
    'legends': { type: 'legends', text: 'dalg', who: 'players' },
    'legend': { type: 'legend', dnaId: 7 },
    'world-almanac': { type: 'world-almanac', text: '' },
    'retired-clone': { type: 'retired-clone', cloneId: 5 },
    'coach-almanac': { type: 'coach-almanac', text: '' },
    'retired-coach': { type: 'retired-coach', record: 0 },
    'retirements': { type: 'retirements' },
    'youth-draft': { type: 'youth-draft' },
    'history': { type: 'history' },
    'user-seasons': { type: 'user-seasons' },
    'honours': { type: 'honours', competition: 0 },
    'honours-table': { type: 'honours-table', season: 1, division: 0 },
    'newspaper': { type: 'newspaper' },
    'newspaper-archive': { type: 'newspaper-archive' },
    'newspaper-issue': { type: 'newspaper-issue', season: 1, tag: 'm12' },
    'cup': { type: 'cup', cup: { kind: 'continental', cup: 1 } },
    'match-state': { type: 'match-state', from: 12, ended: true },
    'match-record': { type: 'match-record', competition: 14, fixture: 0 },
    'managers': { type: 'managers' },
    'manager-card': { type: 'manager-card', clubId: 3 },
    'manager-record': { type: 'manager-record', clubId: 3 },
    'referee-card': { type: 'referee-card', code: 'RFA' },
    'pack-coaches': { type: 'pack-coaches' },
    'next-manager-name': { type: 'next-manager-name', coachId: 4, n: 2 },
  },
}

/** Other valid forms: a null seed, the optional keys left out, a league cup, a club in the market filter. */
export const ALSO_VALID: [Kind, string, string][] = [
  ['session', 'new-career', 'body.seed=null'],
  ['session', 'new-career', 'body.firstName=absent'],
  ['session', 'new-career', 'body.league=absent'],
  ['session', 'new-career', 'body.redraws=absent'],
  ['session', 'world-draw', 'body.redraws=absent'],
  ['session', 'manager-name', 'body.n=0'],
  ['query', 'next-manager-name', 'body.n=0'],
  ['session', 'world-sizes', 'body.size=absent'],   // the sizes on the size in force
  ['command', 'set-match-lineup', 'body.slots=absent'],   // the formation alone, carried by WM-24's rule
  ['command', 'choose-coach', 'body.firstName=absent'],
  ['command', 'set-lineup', 'body.lineup.captains=absent'],
  ['command', 'set-lineup', 'body.lineup.bench=absent'],
  ['command', 'open-negotiation', 'body.feeK=absent'],
  ['command', 'counter', 'body.wageK=absent'],
  ['command', 'open-negotiation', 'body.feeK=absent & body.loanShare=50'],   // WM-271: a loan
  ['command', 'counter', 'body.wageK=absent & body.loanShare=75'],
  ['command', 'accept', 'body.wait=true'],
  ['query', 'squad', 'body.sort=absent'],
  ['query', 'lineup', 'body.lineup=absent'],
  ['query', 'lineup', 'body.lineup.captains=absent'],
  ['query', 'fixtures', 'body.matchday=absent'],
  ['query', 'market', 'body.filter={}'],
  ['query', 'market', 'body.filter.clubId=7'],
  ['query', 'cup', 'body.cup={"kind":"league","league":2}'],
  ['query', 'match-result', 'body.cup={"kind":"continental","cup":1} & body.date=3 & body.homeId=4 & body.awayId=5 & body.division=absent & body.index=absent'],
  ['query', 'transfers', 'body.window="rollover"'],
  ['session', 'simulate-to', 'body.target={"matchday":38}'],   // a league matchday
  ['session', 'simulate-to', 'body.parts=["lineup","captains","tactics"]'],
  ['session', 'simulate-to', 'body.parts=[] & body.talks=false'],
  ['session', 'simulate-to', 'body.talks=true'],
  ['session', 'use-almanac', 'body.almanac={"kind":"official"}'],   // the official almanac and the local almanac name no repository
  ['session', 'use-almanac', 'body.almanac={"kind":"local"}'],
]

type Reason = 'shape' | 'invalid-field'
/**
 * The cases each type with fields refuses, on its body; `invalid-field` unless named, `shape` for `absent`. Every type also
 * refuses an extra key (protocol.test.ts adds it).
 */
export const BODY_CASES: Record<string, (string | [string, Reason])[]> = {
  'new-career': ['clubId=absent', 'clubId=0', 'clubId=1.5', 'clubId="3"', 'seed=absent', 'seed=""', 'seed="x"*65', 'seed=7', 'coachId=0', 'coachId=1.5', 'coachId="4"', 'firstName=5', 'firstName=""', 'firstName="A"*21', 'coachId=absent', ['coachId=absent & firstName=absent', 'shape'], 'league=-1', 'league=1.5', 'league="0"', 'redraws=5', 'redraws=[0,0,0,0,0]', 'redraws=[-1]', 'redraws=[1.5]', 'redraws=[10000]'],
  'coaches': ['seed=absent', 'seed=null', 'seed=""', 'seed="x"*65'],
  'manager-name': ['seed=absent', 'seed=null', 'seed=""', 'seed="x"*65', 'coachId=0', 'coachId="4"', 'n=absent', 'n=-1', 'n=1.5'],
  'world-draw': ['seed=absent', 'seed=null', 'seed=7', 'seed="x"*65', 'redraws="1"', 'redraws=[0,0,0,0,0]', 'redraws=[0,-1]'],
  'bench': ['seed=absent', 'seed=null', 'seed=""', 'seasons=absent', 'seasons=0', 'seasons=31', 'seasons=1.5', 'seasons="10"'],
  'legend-career': ['dnaId=absent', 'dnaId=0', 'dnaId=1.5', 'dnaId="7"'],
  'world-sizes': [['size=null', 'shape'], 'size.areas=[0]', 'size.areas=[0,1,2,3,0]', 'size.areas=[2,0]', 'size.areas=[0,0]', 'size.areas=[0,4]', 'size.areas=[0,1.5]', 'size.secunda="yes"', ['size.secunda=absent', 'shape']],
  'use-size': [['size=absent', 'shape'], 'size.areas=[1]', 'size.areas=[3,1]', 'size.areas=[1,-1]', 'size.secunda=1'],
  'resume-career': ['careerId=absent', 'careerId=3', 'careerId=""', 'careerId="career-0"', 'careerId="career-1.5"', 'careerId="snap-3"', 'careerId="career-"', 'careerId="9"*30'],
  'delete-career': ['careerId=absent', 'careerId=null', 'careerId="career-01"', 'careerId="../career-1"'],
  'export-career': ['careerId=absent', 'careerId=null', 'careerId="career-01"', 'careerId="../career-1"'],
  'check-import': ['bytes=absent', 'bytes=null', 'bytes=[31,139,8]', 'bytes="H4sI"', 'bytes={}'],
  // a repository is GitHub's `owner/name`, read at its latest release, so a branch is an extra key; the official almanac and the
  // local almanac take no other key
  'use-almanac': [
    'almanac=absent', ['almanac=null', 'shape'], 'almanac.kind="gitlab"', 'almanac.repo="no-owner"', 'almanac.repo="a/../b"', 'almanac.repo="a/b c"', 'almanac.repo=7',
    'almanac.repo="x"*141', ['almanac.branch="main"', 'shape'], 'almanac.repo=absent', ['almanac.extra=1', 'shape'],
    ['almanac={"kind":"official","repo":"a/b"}', 'shape'],
  ],
  'legends': ['text=absent', 'text=5', 'text=null', 'text="x"*61', 'who=absent', 'who="referees"', 'who=7'],
  'legend': ['dnaId=absent', 'dnaId=-1', 'dnaId="7"'],
  'world-almanac': ['text=absent', 'text=[]', 'text="x"*61'],
  'retired-clone': ['cloneId=absent', 'cloneId=0', 'cloneId=1.5'],
  'coach-almanac': ['text=absent', 'text=[]', 'text="x"*61'],
  'retired-coach': ['record=absent', 'record=-1', 'record=1.5', 'record="0"'],
  'manager-card': ['clubId=absent', 'clubId=0', 'clubId=1.5', 'clubId="3"'],
  'manager-record': ['clubId=absent', 'clubId=0', 'clubId=1.5', 'clubId="3"'],
  'referee-card': ['code=absent', 'code="rfa"', 'code="RF"', 'code="RFAA"', 'code=7'],
  'next-manager-name': ['coachId=absent', 'coachId=0', 'coachId="4"', 'n=absent', 'n=-1', 'n=1.5'],
  'simulate-to': [
    'target=absent', 'target="next-season"', 'target=null', ['target={}', 'shape'], 'target={"matchday":0}', 'target={"matchday":39}', 'target={"matchday":1.5}', 'target={"matchday":"3"}', ['target={"matchday":3,"day":1}', 'shape'],
    'parts=null', 'parts=5', 'parts="lineup"', 'parts=["bench"]', 'parts=[1]', 'parts=["lineup","lineup"]', 'talks=null', 'talks=1', 'talks="true"',
  ],
  'draft-pick': ['cloneId=absent', 'cloneId=-1', 'cloneId=NaN', 'cloneId=2^53'],
  'set-lineup': [
    'lineup=absent', ['lineup=5', 'shape'], ['lineup.extra=1', 'shape'], 'lineup.formation="6-3-1"', 'lineup.starters="1,2"', 'lineup.starters=[1,0]',
    `lineup.starters=[${Array.from({ length: 33 }, (_, i) => i + 1).join(',')}]`, 'lineup.captains=[1.5]', 'lineup.bench=5', 'lineup.bench=[1,-2]',
  ],
  'set-takers': ['takers=absent', ['takers.penalty=absent', 'shape'], ['takers.extra=[]', 'shape'], 'takers.corner=[1.5]', 'takers.freeKick="7"'],
  'delegate': ['part=absent', 'part="bench"', 'part=1', 'on=absent', 'on=1', 'on="true"', ['extra=1', 'shape']],
  'sign-emergency': ['cloneId=absent', 'cloneId=0'],
  'auto-pick-lineup': ['rotation=absent', 'rotation=1', 'rotation="true"'],
  'set-formation': ['formation=absent', 'formation="6-3-1"', 'formation=442'],
  'set-tactics': ['tactics=absent', 'tactics.tempo=0', 'tactics.width=6', 'tactics.pressing=2.5', ['tactics.lineHeight=absent', 'shape'], ['tactics.flair=3', 'shape']],
  'draft-youth': ['cloneId=absent', 'cloneId=0'],
  'watch-friendly': ['index=absent', 'index=-1', 'index=1.5', 'index="3"'],
  'accept-offer': ['offerId=absent', 'offerId=Infinity'],
  'decline-offer': ['offerId=absent', 'offerId=-Infinity'],
  'choose-coach': ['coachId=absent', 'coachId=0', 'coachId=1.5', 'coachId="4"', 'firstName=5', 'firstName=""', 'firstName="A"*21'],
  'release-clone': ['cloneId=absent', 'cloneId="21"'],
  'end-loan': ['cloneId=absent', 'cloneId="21"'],
  'set-listed': ['cloneId=absent', 'cloneId=1.5', 'listed=absent', 'listed=1', 'listed="true"'],
  'set-loan-listed': ['cloneId=absent', 'cloneId=1.5', 'listed=absent', 'listed=1', 'listed="true"'],
  'set-not-for-sale': ['cloneId=absent', 'cloneId=1.5', 'marked=absent', 'marked=1', 'marked="true"'],
  'open-negotiation': ['cloneId=absent', 'feeK=-1', 'feeK=1.5', 'feeK=NaN', 'feeK=2^53', 'wageK=-5', 'years=0.5', 'loanShare=-25', 'loanShare=1.5', 'loanShare="50"'],
  'counter': ['negotiationId=absent', 'negotiationId=0', 'wageK=NaN', 'years=-1', 'feeK=2^53', 'loanShare=-1', 'loanShare=NaN'],
  'accept': ['negotiationId=absent', 'negotiationId=1.5', 'wait=1', 'wait="true"', 'wait=null'],
  'walk-away': ['negotiationId=absent', 'negotiationId=null'],
  'settle-purchases': ['buy=absent', 'wait=absent', 'buy=5', 'wait="2"', 'buy=[0]', 'buy=[1.5]', 'wait=[-1]', 'buy=["2"]'],
  'answer-wait': ['negotiationId=absent', 'negotiationId=0', 'negotiationId=1.5', 'yes=absent', 'yes=1', 'yes="true"'],
  'advance-match': ['toMinute=absent', 'toMinute=1.5', 'toMinute=-1', 'toMinute=NaN', 'toMinute=2^53', 'toMinute="45"'],
  'substitute': ['outId=absent', 'inId=absent', 'outId=0', 'inId=-4'],
  'withdraw-substitution': ['inId=absent', 'inId=0', 'inId=null'],
  'take-back-change': ['cloneId=absent', 'cloneId=0', 'cloneId=null'],
  'set-match-lineup': ['formation=absent', 'formation="6-3-1"', 'formation=4', 'slots=5', 'slots.3="ST"', 'slots.0=null'],
  'squad': ['clubId=absent', 'clubId=0', 'sort.key="pace"', 'sort.dir="up"', ['sort.extra=1', 'shape'], 'filter.role="GK"', 'filter.position="ST"'],
  'clone': ['cloneId=absent', 'cloneId=NaN'],
  'match-state': ['from=-1', 'from=1.5', 'from="3"', 'ended=1'],
  'match-record': ['competition=absent', 'competition=-1', 'fixture=absent', 'fixture=1.5', 'fixture="3"'],
  'newspaper-issue': ['season=absent', 'season=0', 'tag=absent', 'tag=5', 'tag="x1"', 'tag="m123"'],
  'lineup': [['lineup=5', 'shape'], ['lineup.extra=1', 'shape'], 'lineup.formation="6-3-1"', 'lineup.starters=[0]', 'lineup.captains=4'],
  'slot-candidates': ['slotIndex=absent', 'slotIndex=-1', 'formation="6-3-1"'],
  'standings': ['division=-1', 'division=0.5'],
  'fixtures': ['matchday=0', 'division=NaN'],
  'scorers': ['division="0"'],
  'matchday-result': ['matchday=absent', 'matchday=0', 'division=-1'],
  'cup-day-result': ['date=absent', 'date=0', 'date=1.5', 'date="5"', 'date=null'],
  'match-result': ['division=absent', 'division=-1', 'index=absent', 'index=1.5', 'index="0"'],
  'friendly-result': ['day=absent', 'day=0', 'day=1.5', 'day="5"', 'day=null'],
  'market': ['filter=absent', 'filter.role="X"', 'filter.minAge=-1', 'filter.clubId=0', 'filter.listedOnly=1', 'filter.maxValueK=2^53', ['filter.extra=1', 'shape']],
  'transfers': ['window="spring"', 'season=0', 'clubId=1.5'],
  'finances': ['clubId=0', 'clubId=null'],
  'probable-lineup': ['clubId=absent', 'clubId=0', 'clubId=1.5', 'clubId="4"', 'clubId=null'],
  'club-kits': ['clubId=absent', 'clubId=0', 'clubId=1.5', 'clubId="4"', 'clubId=null'],
  'friendlies': ['clubId=absent', 'clubId=0', 'clubId=1.5', 'clubId="4"', 'clubId=null'],
  'cup': ['cup=absent', ['cup={"kind":"league"}', 'shape'], 'cup={"kind":"continental","cup":2}', 'cup={"kind":"national","cup":0}', ['cup.extra=1', 'shape']],
  'honours': ['competition=absent', 'competition=-1', 'competition=1.5', 'competition="0"'],
  'honours-table': ['season=absent', 'season=0', 'season=1.5', 'season="1"', 'division=absent', 'division=-1', 'division=1.5', 'division="0"'],
}

export const sample = (kind: Kind, type: string, id = 7): Request => ({ v: 1, id, kind, body: structuredClone(VALID[kind][type]) }) as Request

function valueOf(token: string): unknown {
  if (token === 'NaN') return NaN
  if (token === 'Infinity') return Infinity
  if (token === '-Infinity') return -Infinity
  if (token === '2^53') return 2 ** 53
  const repeated = /^(".*")\*(\d+)$/.exec(token)
  if (repeated) return (JSON.parse(repeated[1]) as string).repeat(Number(repeated[2]))
  return JSON.parse(token)
}

/** The message with one `<path>=<value>` case applied, as a new object; cases joined by ` & ` are applied in turn. */
export function withCase(message: unknown, assignment: string): Record<string, unknown> {
  if (assignment.includes(' & ')) return assignment.split(' & ').reduce((m: unknown, a) => withCase(m, a), message) as Record<string, unknown>
  const copy = structuredClone(message) as Record<string, unknown>
  const eq = assignment.indexOf('=')
  const keys = assignment.slice(0, eq).split('.'), token = assignment.slice(eq + 1)
  const target = keys.slice(0, -1).reduce((node: Record<string, unknown>, k) => node[k] as Record<string, unknown>, copy)
  const last = keys[keys.length - 1]
  if (token === 'absent') delete target[last]
  else target[last] = valueOf(token)
  return copy
}
