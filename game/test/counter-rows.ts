// the record the page plays carries the engine's counter-attacks, one-on-ones and mentality (specs/game-ui-matchpage.tsv UI-979);
// the commentary names them (UI-980); the match report counts the counter-attacks (UI-985). Run by the game-ui-matchpage adapter
// and by `node -e "import('./game/test/counter-rows.ts')..."`.
import assert from 'node:assert/strict'

import { COMMENTARY_EN } from '../src/i18n/commentary.en.ts'
import { createCommentary, type Commentary, type ToldLine } from '../src/i18n/commentary.ts'
import { exportRows, PitchFeed } from '../src/components/match/record.ts'
import { reportStats } from '../src/components/match/report.ts'
import { en } from '../src/i18n/en.ts'
import { followedViews } from '../../packages/engine/test/followed-rows.ts'
import type { MatchEventView, MatchMinuteView } from '../src/worker/protocol.ts'

type Ref = [number, number]
const SEEDS = ['scan-2', 'scan-9', 'scan-14'] as const
const S = (side: 'home' | 'away' | null | undefined): number => (side === 'home' ? 0 : 1)
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const tokenOf = (r: Ref | null) => (r ? `⟦${r[0]}:${r[1]}⟧` : null)
function refOf(sheet: MatchMinuteView['sheet'], id: number | null): Ref | null {
  if (id === null) return null
  for (const s of [0, 1] as const) {
    const k = sheet[s].apps.findIndex((a) => a.cloneId === id)
    if (k >= 0) return [s, k]
  }
  throw new Error(`clone ${id} is not on the sheet`)
}

/** Whether `text` holds `line` with its placeholders filled by `vars` (names as ⟦side:index⟧ tokens). */
function lineMatches(text: string, line: string, vars: Record<string, string | null>): boolean {
  const parts = line.split(/\{(\w+)\}/)
  let pattern = ''
  for (let i = 0; i < parts.length; i += 2) {
    pattern += escapeRe(parts[i])
    if (i + 1 < parts.length) {
      const v = vars[parts[i + 1]]
      pattern += v == null ? '.+?' : escapeRe(v)
    }
  }
  return new RegExp(pattern).test(text)
}
function catalogueMatches(key: string, text: string, vars: Record<string, string | null>): boolean {
  const lines = COMMENTARY_EN[key]
  assert.ok(lines?.length, `the commentary catalogue has the key ${key}`)
  return lines.some((l) => lineMatches(text, l, vars))
}
function actionVars(e: MatchEventView, sheet: MatchMinuteView['sheet']): Record<string, string | null> {
  const side = S(e.side), lane = e.zone === 15 ? 1 : e.zone % 3
  return {
    name: tokenOf(refOf(sheet, e.shooterId ?? e.cloneId)), other: tokenOf(refOf(sheet, e.otherId)), gk: tokenOf(refOf(sheet, e.keeperId)),
    team: `⟦c${side}⟧`, opp: `⟦c${1 - side}⟧`,
    lane: ['on the left', 'through the middle', 'on the right'][lane], from: ['from the left', 'from the middle', 'from the right'][lane],
  }
}

/** UI-979: the record carries each action's break (cn), one-on-one (oo, gk), rounded end (rd) and the sides' mentality (mt). */
export function recordCounters(): void {
  let cn = 0, shot = 0, round = 0
  for (const seed of SEEDS) {
    const { views } = followedViews(seed)
    const last = views.at(-1)!
    const events = views.flatMap((v) => v.events)
    const rows = exportRows(events, last.sheet)
    const acts = rows.flatMap((r) => r.acts)
    const actions = events.filter((e) => e.act)
    assert.equal(acts.length, actions.length, `${seed}: one record action per view action`)
    actions.forEach((e, i) => {
      const a = acts[i], at = `${seed} ${e.minute}+${e.plus} ${e.kind}`
      assert.equal(a.cn === true, e.counter === true, `${at}: cn`)
      if (e.counter) { assert.equal(a.cn, true, `${at}: cn true`); cn++ }
      assert.equal(a.oo ?? null, e.oneOnOne, `${at}: oo`)
      if (e.oneOnOne) {
        assert.deepEqual(a.gk, refOf(last.sheet, e.keeperId), `${at}: gk`)
        if (e.oneOnOne === 'shot') shot++
        if (e.oneOnOne === 'round') round++
      } else if (e.setPiece !== 'penalty') {
        assert.equal(a.gk ?? null, null, `${at}: gk only on a one-on-one`)
      }
      assert.equal(a.rd ?? null, e.rounded, `${at}: rd`)
      assert.deepEqual(a.mt ?? [], e.mentality, `${at}: mt`)
    })
  }
  assert.ok(cn >= 1, `breaks in the record: ${cn}`)
  assert.ok(shot >= 1, `one-on-one shots in the record: ${shot}`)
  assert.ok(round >= 1, `one-on-ones round the keeper in the record: ${round}`)
}

/** UI-980: the commentary tells every break and every one-on-one with the key of its case. */
export function commentaryCounters(): void {
  let checked = 0
  for (const seed of SEEDS) {
    const { views } = followedViews(seed)
    const last = views.at(-1)!
    const base = createCommentary(seed), tolds: ToldLine[] = []
    const talk: Commentary = {
      ...base,
      told: (events, ctx) => { const r = base.told(events, ctx); tolds.push(r); return r },
    }
    const feed = new PitchFeed(talk)
    views.forEach((v, i) => feed.add(v, i === views.length - 1))
    const rows = feed.rows
    assert.equal(tolds.length, rows.length, `${seed}: one told line per row`)
    rows.forEach((r) => {
      for (const ev of r.ev) if (ev.k === 'counter') {
        const ref = ev.a as Ref | null
        assert.ok(ref, `${seed} ${r.t}+${r.p}: the counter event names the clone who won the ball`)
        const side = Number(ev.s), vars = { name: tokenOf(ref), team: `⟦c${side}⟧`, opp: `⟦c${1 - side}⟧` }
        assert.ok(catalogueMatches('counter', r.text, vars), `${seed} ${r.t}+${r.p}: the counter line is told: ${r.text}`)
      }
    })
    for (const e of views.flatMap((v) => v.events).filter((x) => x.act && x.oneOnOne && x.kind !== 'own-goal')) {   // an own goal keeps its own line
      const ri = rows.findIndex((r) => r.t === e.minute && r.p === e.plus)
      assert.ok(ri >= 0, `${seed} ${e.minute}+${e.plus}: the one-on-one has a row`)
      const row = rows[ri], told = tolds[ri], at = `${seed} ${e.minute}+${e.plus} ${e.kind}`, vars = actionVars(e, last.sheet)
      if (e.kind === 'goal') {
        const key = e.oneOnOne === 'round' ? 'how.rounded' : 'how.one-on-one'
        assert.ok(catalogueMatches(key, row.text, vars), `${at}: the goal tells ${key}: ${row.text}`)
        assert.ok(told.key?.startsWith('goal.'), `${at}: the minute's focus is the goal: ${told.key}`)
      } else {
        const deflected = e.kind === 'wide' && !e.woodwork && e.restart === 'corner'
        const kind = e.kind === 'wide' && e.woodwork ? 'woodwork' : e.kind
        const key = e.oneOnOne === 'shot' && ['save', 'wide', 'blocked', 'woodwork'].includes(kind)
          ? `one-on-one.${deflected && kind === 'wide' ? 'deflected' : kind}`
          : e.rounded ? `rounded.${deflected && e.rounded === 'shot' ? 'deflected' : e.rounded}` : null
        assert.ok(key, `${at}: a one-on-one line for the case`)
        const lines = COMMENTARY_EN[key]
        assert.ok(lines?.length, `${at}: the catalogue has ${key}`)
        assert.equal(told.key, key, `${at}: the told key`)
        assert.ok(told.variant >= 0 && told.variant < lines.length, `${at}: the told variant`)
        assert.ok(lineMatches(row.text, lines[told.variant], vars), `${at}: the line is in the row: ${lines[told.variant]} | ${row.text}`)
      }
      checked++
    }
  }
  assert.ok(checked >= 1, `one-on-ones told: ${checked}`)
}

/** UI-985: the match report counts the counter-attacks last, with the game's label. */
export function reportCounters(): void {
  const EN = en as unknown as Record<string, string | undefined>
  assert.equal(EN['report.stat.counters'], 'Counter-attacks')
  for (const seed of SEEDS) {
    const { views } = followedViews(seed)
    const v = views.at(-1)!
    const stats = reportStats(v)
    const row = stats.at(-1)
    assert.ok(row, `${seed}: the report has statistics`)
    assert.equal(row.key, 'counters', `${seed}: counters is the last row`)
    assert.equal(row.label, 'report.stat.counters', `${seed}: the counters row's label`)
    assert.equal(stats.filter((x) => x.key === 'counters').length, 1, `${seed}: counters appears once`)
    const idx = v.statKeys.indexOf('counters')
    assert.ok(idx >= 0, `${seed}: statKeys holds counters`)
    const last = v.events.findLast((e) => e.stats.length === 2)
    const want: [number, number] = last ? [last.stats[0][idx] ?? 0, last.stats[1][idx] ?? 0] : [0, 0]
    assert.deepEqual(row.values, want, `${seed}: counters values`)
  }
}
