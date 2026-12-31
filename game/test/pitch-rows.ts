// The rows of the record the chronicle page plays (components/match/record.ts; specs/game-ui-match.tsv UI-228), run by
// pitch-record.test.ts and by the row's executor: built from the followed match's views, the record equals VIS-029's export of the
// same views; fed a view at a time, as the screen reads them, it gives each minute once, with the changes made at a stop opening
// the next minute, and its lines carry the marks the page reads.
import assert from 'node:assert/strict'

import { COMMENTARY_EN } from '../src/i18n/commentary.en.ts'
import { createCommentary } from '../src/i18n/commentary.ts'
import { PitchFeed, exportRows, onName, type PageRow } from '../src/components/match/record.ts'
import { reportLines, reportRows } from '../src/components/match/report.ts'
import { atMatchday, exportOfViews, followedViews } from '../../packages/engine/test/followed-rows.ts'
import { applyCommand, lastMinute, runQuery, WM153, type Command, type MatchMinuteView, type Session } from '@football-reborn/engine'
import { nextMinute } from '../src/components/match/clock.ts'

const TOKEN = /⟦(\d):(\d+)⟧/g
export const ANIMS = new Set(['tackle', 'contest', 'interception', 'dribble', 'shield'])
const OPENERS = new Set(['kick-off', 'second-half', 'extra-time', 'extra-second'])
const withoutSlide = (rows: PageRow[]) => rows.map((r) => ({ t: r.t, p: r.p, g: r.g, acts: r.acts.map(({ sl: _, ...a }) => a), ev: r.ev }))

/** The record of a seed's followed match: VIS-029's export, each minute once, and the line's text and marks. */
export function recordOfViews(seed: string): void {
  const { views } = followedViews(seed)
  const last = views.at(-1)!, batch = exportRows(views.flatMap((v) => v.events), last.sheet)
  assert.deepEqual(withoutSlide(batch), exportOfViews(views).rows)
  for (const r of batch) for (const a of r.acts) assert.equal(typeof a.sl, 'boolean')
  // the feed names the substitute of a change called, withdrawn or lapsed, who is on the sheet only once he comes on
  for (const r of batch) for (const e of r.ev) if (typeof e.on === 'number') e.on = onName(last, e.on)

  const feed = new PitchFeed(createCommentary(seed))
  views.forEach((v, i) => feed.add(v, i === views.length - 1))
  const rows = feed.rows
  // the feed's rows, consecutive rows of one minute taken together, give each minute once, in order, with the minute's actions
  const groups: { t: number; p: number; acts: PageRow['acts']; rows: number[] }[] = []
  rows.forEach((r, i) => {
    const g = groups.at(-1)
    if (g && g.t === r.t && g.p === r.p) { g.acts.push(...r.acts); g.rows.push(i) }
    else groups.push({ t: r.t, p: r.p, acts: [...r.acts], rows: [i] })
  })
  assert.deepEqual(groups.map((g) => [g.t, g.p]), batch.map((r) => [r.t, r.p]))
  groups.forEach((g, k) => assert.deepEqual(g.acts, batch[k].acts, `${g.t}+${g.p}`))
  const batchOfRow = new Map<number, number>()
  groups.forEach((g, k) => g.rows.forEach((i) => batchOfRow.set(i, k)))
  // the events in the same order, a minute's late ones moved to open the next minute, and a remainder row's counted from its own first action
  const flat = (rs: PageRow[]) => rs.flatMap((r, i) => r.ev.map((e) => ({ i, e })))
  const fed = flat(rows), all = flat(batch)
  assert.equal(fed.length, all.length)
  const order = (x: { e: Record<string, unknown> }) => JSON.stringify({ ...x.e, n: 0 })
  assert.deepEqual(new Set(fed.map(order)), new Set(all.map(order)))
  const used = new Set<number>()
  for (const f of fed) {
    const j = all.findIndex((x, k) => !used.has(k) && order(x) === order(f)), b = all[j]
    used.add(j)
    const k = batchOfRow.get(f.i)!
    if (k === b.i) {
      const own = groups[k].rows
      if (f.i === own[0]) assert.deepEqual(f.e, b.e)
      else assert.deepEqual({ ...f.e, n: 0 }, { ...b.e, n: 0 }, `${rows[f.i].t}+${rows[f.i].p}: remainder event`)
    } else {   // held: a minute's late event moved to open the next minute
      assert.equal(k, b.i + 1)
      assert.equal(f.i, groups[b.i + 1].rows[0])
      assert.equal(f.e.n, -1)
    }
  }

  const apps = last.sheet.map((s) => s.apps.length)
  for (const [i, r] of rows.entries()) {
    const at = `${seed} ${r.t}+${r.p}`
    assert.ok(r.text.length > 0, `${at} has a line`)
    assert.doesNotMatch(r.text, /\{\w+\}/, `${at}: every placeholder filled`)
    for (const m of [...r.text.matchAll(TOKEN), ...r.post.join(' ').matchAll(TOKEN)]) assert.ok(+m[2] < apps[+m[1]], `${at}: ${m[0]} is on the sheet`)
    if (r.acts.length === 0) assert.equal(r.fa, -1, `${at}: no action, fa -1`)
    if (r.fa >= 0) assert.ok(r.fa < r.acts.length, `${at}: the told action is the minute's`)
    if (r.anim) assert.ok(ANIMS.has(r.anim), at)
    for (const ref of [r.fn, r.fo]) if (ref) assert.ok(r.text.includes(`⟦${ref[0]}:${ref[1]}⟧`), `${at}: the line names ${ref}`)
    if (r.wood) assert.ok(r.acts[r.fa]?.ww, `${at}: the line names the frame of a woodwork action`)
    // the sentence that opens a half starts the line of the half's first minute, and only there
    const opens = i === 0 || r.ev.some((e) => OPENERS.has(String(e.k)))
    assert.equal(r.ko !== undefined, opens, `${at}: ko`)
    if (r.ko) assert.ok(r.text.startsWith(r.ko), at)
  }
  assert.ok(rows.some((r) => r.fn), `${seed}: some line names a clone the pitch shows`)
  // the score lines close the halves, the last the match
  assert.equal(rows.at(-1)!.post.length > 0, true)
  assert.ok(rows.some((r) => r.post.some((p) => p.includes(`⟦c0⟧ ${r.g[0]}-${r.g[1]} ⟦c1⟧`))))
}

/** A change called at the user's stop opens the next minute as called and untold; the substitution is told in the minute it is made,
 *  at the first stoppage of play; the stop is the sheet's. */
export function stopSubstitution(): void {
  const s: Session = atMatchday('g10k')
  const ok = (cmd: Command) => { const r = applyCommand(s, cmd); assert.ok(r.ok, cmd.type) }
  ok({ type: 'open-match' })
  const f = s.match!.f, feed = new PitchFeed(createCommentary('stop'))
  let next = 0
  const read = (ended = false) => {
    const v = runQuery(s, ended ? { type: 'match-state', from: next, ended: true } : { type: 'match-state', from: next }) as MatchMinuteView
    next = v.next; feed.add(v, ended); return v
  }
  let v = read()
  const play = () => {
    if (v.stop) for (const x of [...f.short]) ok({ type: 'substitute', outId: x.app.id, inId: null })
    ok({ type: 'advance-match', toMinute: Math.min(nextMinute(v), lastMinute(f)) }); v = read()
  }
  while (v.minute < 30 || v.stop) play()
  const rows = feed.rows.length, S = f.m.sides[f.side], off = S.xi.find((c, i) => c && i > 0)!, on = S.bench[0]
  const side = f.side, app = v.sheet[side].apps.length, minute = v.minute
  ok({ type: 'stop-match' }); read()
  ok({ type: 'substitute', outId: off.id, inId: on }); read()
  assert.equal(feed.rows.length, rows, 'the stop and the call add no minute')
  play()
  const row = feed.rows[rows]
  assert.deepEqual([row.t, row.p], [minute + 1, 0])
  const early = row.ev.filter((e) => e.n === -1)
  assert.deepEqual(early.slice(0, 2).map((e) => e.k), ['stop', 'called'])
  assert.ok((early[1].on as { c: string }).c.length > 0, 'the board names the clone coming on')
  const told = (e: Record<string, unknown>) => e.k === 'sub' && JSON.stringify(e.a) === JSON.stringify([side, app])
  for (let i = 0; i < 20 && !feed.rows.some((r) => r.ev.some(told)); i++) play()
  const made = feed.rows.find((r) => r.ev.some(told))
  assert.ok(made, 'the change is made')
  assert.ok(made.text.includes(`⟦${side}:${app}⟧`), 'the line of the minute it is made tells the change')
  assert.ok(feed.rows.slice(rows, feed.rows.indexOf(made)).every((r) => !r.text.includes(`⟦${side}:${app}⟧`)), 'and no line before it')
  for (const l of COMMENTARY_EN['stop.user']) {
    const words = l.split(/\{\w+\}/).map((x) => x.trim()).sort((a, b) => b.length - a.length)[0]
    assert.ok(!row.text.includes(words), `the stop's line is the sheet's: ${words}`)
  }
}

/** The report of a match the user stopped, built at once from its record, tells the lines the page built minute by minute. */
export function reportAfterStop(): void {
  const s: Session = atMatchday('g10k')
  const ok = (cmd: Command) => { const r = applyCommand(s, cmd); assert.ok(r.ok, cmd.type) }
  ok({ type: 'open-match' })
  const f = s.match!.f
  const view = (from: number, ended = false) => runQuery(s, ended ? { type: 'match-state', from, ended: true } : { type: 'match-state', from }) as MatchMinuteView
  let v = view(0)
  const feed = new PitchFeed(createCommentary(`1-${v.competition}-${v.fixture}`))
  feed.add(v)
  const stops = [20, 33, 60]
  while (s.match?.f === f) {
    if (v.stop) for (const x of [...f.short]) ok({ type: 'substitute', outId: x.app.id, inId: null })
    if (!v.stop && v.minute >= stops[0]) { stops.shift(); ok({ type: 'stop-match' }); v = view(v.next); feed.add(v) }
    ok({ type: 'advance-match', toMinute: Math.min(nextMinute(v), lastMinute(f)) })
    const ended = s.match?.f !== f
    v = view(v.next, ended); feed.add(v, ended)
  }
  assert.equal(stops.length, 0, 'the match is stopped three times')
  const whole = view(0, true)
  assert.equal(whole.events.filter((e) => e.kind === 'stop' && e.stop === 'user').length, 3)
  assert.deepEqual(reportLines(reportRows(whole, 1)), reportLines(feed.rows))
}

/** a minute a stop of the match's own broke off: the rest of it is a row of its own at the same minute, opening with the change made
 *  at the stop. */
export function stopInsideMinute(): void {
  const seeds = ['g16w', ...Array.from({ length: 12 }, (_, i) => `g16w-${i + 1}`)]
  for (const seed of seeds) {
    const s: Session = atMatchday(seed)
    const ok = (cmd: Command) => { const r = applyCommand(s, cmd); assert.ok(r.ok, `${seed}: ${cmd.type}`) }
    ok({ type: 'open-match' })
    const f = s.match!.f, feed = new PitchFeed(createCommentary(seed))
    let next = 0
    const read = (ended = false) => {
      const v = runQuery(s, ended ? { type: 'match-state', from: next, ended: true } : { type: 'match-state', from: next }) as MatchMinuteView
      next = v.next
      const added = feed.add(v, ended)
      return { v, added }
    }
    let v = read().v
    while (s.match?.f === f) {
      const S = f.m.sides[f.side]
      if (f.stop?.waits) {
        if (v.midMinute && v.stop?.cause === 'injury' && S.subs < 3 && S.bench.length > 0) {
          const stopRow = feed.rows.at(-1)!
          assert.deepEqual([stopRow.t, stopRow.p], [v.minute, v.plus], `${seed}: the stop's row is that minute`)
          const stopEv = stopRow.ev.find((e) => e.k === 'stop')
          assert.ok(stopEv, `${seed}: the stop row holds the stop`)
          assert.equal(stopEv.n, stopRow.acts.length - 1, `${seed}: the stop follows the minute's last action shown`)
          const halfTime = COMMENTARY_EN['half-time'].map((l) => l.split(/\{\w+\}/)[0])
          assert.ok(!stopRow.post.some((p) => halfTime.some((h) => p.startsWith(h))), `${seed}: no half-time line while the minute is open`)
          for (const x of [...f.short]) ok({ type: 'substitute', outId: x.app.id, inId: S.bench[0] })
          for (const c of S.xi) if (c) { c.cm = 0; c.nc = 0; c.foulMult = 0 }   // the rest of the minute plays with no injury or card of the user's
          ok({ type: 'advance-match', toMinute: Math.min(f.m.minute + 1, lastMinute(f)) })
          const r = read(s.match?.f !== f)
          assert.ok(r.added.length > 0, `${seed}: the rest of the minute gives a row`)
          const rest = r.added[0]
          assert.deepEqual([rest.t, rest.p], [stopRow.t, stopRow.p], `${seed}: the rest is the same minute`)
          assert.equal(rest.acts.length + stopRow.acts.length, WM153.actions, `${seed}: the minute's actions`)
          const first = rest.ev[0]
          assert.ok(first && first.k === 'injury-sub', `${seed}: the rest opens with the change`)
          assert.equal(first.n, -1, `${seed}: the change is before the first action`)
          const side = v.userSide === 'home' ? 0 : 1
          const injured = [side, v.sheet[side].apps.findIndex((a) => a.cloneId === v.stop!.cloneId)]
          assert.deepEqual(first.b, injured, `${seed}: the change names the injured clone`)
          return
        }
        for (const x of [...f.short]) ok({ type: 'substitute', outId: x.app.id, inId: S.subs < 3 && S.bench.length ? S.bench[0] : null })
      } else {
        for (const c of S.xi) if (c) c.cm = S.subs < 3 ? 150 : 0
        ok({ type: 'advance-match', toMinute: Math.min(f.m.minute + 1, lastMinute(f)) })
      }
      v = read(s.match?.f !== f).v
    }
  }
  assert.fail('no seed gave a mid-minute injury stop answered with a bench clone')
}

/** UI-385: seeds g16w-458…g16w-473, and after them until one lapses a change (at most g16w-557), followed to the end, the user
 *  calling a change at a stop of his after minute 89: a change of either side still called at full time lapses, after the last
 *  action; the last minute's line says so and names the clone who stays on, and no line tells a substitution of his. */
export function lapsedAtFullTime(): void {
  const lines = COMMENTARY_EN.lapsed.map((l) => l.split(/\{\w+\}/).map((x) => x.trim()).sort((a, b) => b.length - a.length)[0])
  let lapsed = 0
  // a match lapses a change when no stoppage of play comes from minute 90 to the end of the added time: of these seeds g16w-473 and
  // g16w-544 do. The seeds after 473 are read until one lapses a change, since the engine's moves change the matches.
  for (let i = 458; i < 558 && (i < 474 || lapsed === 0); i++) {
    const seed = `g16w-${i}`
    const s: Session = atMatchday(seed)
    const ok = (cmd: Command) => { const r = applyCommand(s, cmd); assert.ok(r.ok, `${seed}: ${cmd.type}`) }
    ok({ type: 'open-match' })
    const f = s.match!.f, m = f.m, S = m.sides[f.side], feed = new PitchFeed(createCommentary(seed))
    let next = 0
    const read = (ended = false) => {
      const v = runQuery(s, ended ? { type: 'match-state', from: next, ended: true } : { type: 'match-state', from: next }) as MatchMinuteView
      next = v.next; feed.add(v, ended); return v
    }
    let v = read()
    while (s.match) {
      if (v.stop) for (const x of [...f.short]) ok({ type: 'substitute', outId: x.app.id, inId: null })
      if (!f.stop && m.minute === 89 && S.subs + S.called.length < 3) {
        ok({ type: 'stop-match' }); read()
        const off = S.xi.find((c, k) => c && k > 0 && !S.called.some((x) => x.outId === c.id))!
        ok({ type: 'substitute', outId: off.id, inId: S.bench.find((b) => !S.called.some((x) => x.inId === b))! }); read()
      }
      ok({ type: 'advance-match', toMinute: Math.min(nextMinute(v), lastMinute(f)) })
      v = read(!s.match)
    }
    const t = m.trace!, lastAct = t.findLastIndex((e) => e.act), last = feed.rows.at(-1)!
    t.forEach((e, k) => {
      if (e.kind !== 'lapsed' || k < lastAct) return
      const side = e.side === 'home' ? 0 : 1, app = v.sheet[side].apps.findIndex((a) => a.cloneId === e.otherId)
      assert.ok(lines.some((l) => last.text.includes(l)), `${seed}: the last minute's line says the change lapsed: ${last.text}`)
      assert.ok(last.text.includes(`⟦${side}:${app}⟧`), `${seed}: and names the clone who stays on`)
      assert.ok(!feed.rows.some((r) => r.ev.some((x) => x.k === 'sub' && JSON.stringify(x.b) === JSON.stringify([side, app]))), `${seed}: no substitution of his`)
      lapsed++
    })
  }
  assert.ok(lapsed >= 1, `changes lapsed at full time: ${lapsed}`)
}
