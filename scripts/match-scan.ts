// The match scan: plays seeded followed matches with the engine, builds the record the match page plays from
// them as the game does (game/src/components/match/record.ts), draws each one on game/pages/match/page.html frame by frame
// at 1x (60 frames a second) in headless Chromium, and counts, per match:
//   the engine's moves (WM-153, WM-205…WM-211) a player would not choose but by mistake: a ball the side keeps moved from the FW line
//   back to its own DF line or keeper (front→DF) or its own DM line (front→DM); a ball moved from a wide DF zone to the keeper, the
//   centre of the DF line or the far wide DF zone;
//   the page's drawing of each pass from one clone to another: a pass played from the opponent's last fifth back into the
//   passer's own half (front-back), a pass from wide in the side's own last fifth whose path crosses or ends in its own penalty
//   area to a team-mate other than the keeper (wide-box), a pass whose receiver is more than 3 m from the ball when it reaches him
//   (no-mate), a keeper's pass to a team-mate in his area with an opponent within 2 m of him (gk-marked);
//   every start and turn of the ball (as check-ball.mjs finds them), and every ball slowed under 5 m/s struck on, with no clone of the side
//   that plays it within 1.5 m (of his hands when he holds it), by what moves the ball;
//   every chest control drawn, with the ball's centre against the clone's waist when the pose starts, when it is full and
//   while it is held.
//   each carry of one clone on the ball that brings it more than 25 m back towards his own goal, with the nearest opponent on the
//   way back, by the holder's line, the segments it spans and their acts;
//   each stretch of live play longer than 3 s with no pass, duel, shot or restart drawn (its segments and the engine's actions), and
//   each run that turns back twice within 2 s (its legs, its move and whether the clone had a part in the play);
//   each shot that won a corner (wide or blocked, or a rounded keeper's corner): the engine's counts and the page's touch, line and words.
// A change to the chain or to the page is checked with it.
//   node scripts/match-scan.ts scan [--matches 200] [--per 10] [--out dir] [--reuse] [--touches]  the engine's and the page's counts (--reuse: the records of out;
//                                                                                             --touches: every start and turn kept)
//   node scripts/match-scan.ts restarts [--matches 200] [--per 10] [--out dir] [--reuse]  each restart's taker against the next to play the ball, in the engine's actions and on the page
//   node scripts/match-scan.ts own-goals [--matches 200] [--per 10] [--out dir] [--reuse]  each own goal's author, touch, panel, banner and scorers on the match page
//   node scripts/match-scan.ts deflections [--matches 200] [--per 10] [--out dir] [--reuse]  each shot that won a corner on the match page: its touch, line and words
//   node scripts/match-scan.ts analyse <dir>                                                    a scan's page patterns by the engine's move
//   node scripts/match-scan.ts rules <dir>                                                      a scan's passes by the rules of UI-476
//   node scripts/match-scan.ts carries <dir>                                                    a scan's carries back more than 25 m, one line each
//   node scripts/match-scan.ts still <dir>                                                      a scan's stretches longer than 3 s with nothing drawn, one line each
//   node scripts/match-scan.ts pages --seeds seed:club[:n],… [--matchdays 1] --out dir        the page the e2e rows play (UI-448, UI-451, UI-456, UI-476); :n, that career's n-th match alone
//                                    [--goals-as-own]                                         UI-2501: every goal from play made an own goal
//                                    [--keeper-lost N]                                         UI-728: the opponent's keeper hurt at minute N with its changes made
// Needs build/runtime-pack.json.gz (make runtime-pack) and the Chromium that Playwright installs.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'

import type { RuntimePack } from '../packages/contract/src/index.ts'
import { applyCommand, buildPackIndex, createCareer, pendingDecisions, runQuery, type Command, type MatchMinuteView, type PackIndex, type Session } from '../packages/engine/src/index.ts'
import { matchHead, PitchFeed, type PageMatch } from '../game/src/components/match/record.ts'
import { createCommentary } from '../game/src/i18n/commentary.ts'
import { lookOf } from '../game/pages/shared/look-shapes.ts'
import { gkPlace, hurtLater, leaveNow } from '../packages/engine/src/chain.ts'
import { WM161 } from '../packages/engine/src/constants.ts'
import { DEFLECT_PROBE, OG_PROBE, PROBE, RESTART_PROBE, carryCounts, carryMove, carriesBack, dribCounts, idleStretches, kept, lowChests, passKind, ruleCounts, stillCounts, unplayedBalls, type ProbeAct, type ProbeDeflection, type ProbeOwnGoal, type ProbeResult, type ProbeRestart } from './match-scan-page.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// the page's own modules, plain JavaScript with no types: what the scan uses of them
const MATCH_PAGE = path.join(ROOT, 'game/pages/match')
const { assemblePage } = (await import(pathToFileURL(path.join(MATCH_PAGE, 'assemble.mjs')).href)) as { assemblePage: (x: { matches: unknown[]; colours: unknown }) => string }
const { COLOURS, matchKit } = (await import(pathToFileURL(path.join(MATCH_PAGE, 'kits.mjs')).href)) as { COLOURS: unknown; matchKit: (a: unknown, b: unknown) => { kit: unknown; ref: unknown } }
const arg = (name: string, d: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : d }

// ── the engine's matches ─────────────────────────────────────────────────────────────────────────
function loadPack(): PackIndex {
  const json = gunzipSync(fs.readFileSync(path.join(ROOT, 'build/runtime-pack.json.gz')))
  return buildPackIndex(JSON.parse(json.toString('utf8')) as RuntimePack, createHash('sha256').update(json).digest('hex'))
}
const coachOf = (pack: PackIndex) => { const cs = [...pack.pack.coaches].sort((a, b) => a.id - b.id); return (cs.find((c) => !pack.dnaById.has(c.person as never)) ?? cs[0]).id }

/** The followed matches of a career of seed `seed`, its user club the `k`-th of the league: `n` matchdays, each followed to its end. */
/**
 * UI-728: the followed match played to minute `at`, the user's hurt clones answered a clone short, then the opponent's keeper hurt
 * with its changes made, so an outfield clone goes in goal for him (WM-256). The engine's injury, forced on the match for the page's row.
 */
function loseKeeper(s: Session, ok: (cmd: Command) => void, at: number) {
  const f = (s as unknown as { match: { f: { m: Parameters<typeof leaveNow>[0]; side: 0 | 1; short: { app: { id: number } }[] } } }).match.f, m = f.m
  for (let g = 0; m.minute < at && g < 60; g++) {
    for (const x of [...f.short]) ok({ type: 'substitute', outId: x.app.id, inId: null } as Command)
    ok({ type: 'advance-match', toMinute: at } as Command)
  }
  for (const x of [...f.short]) ok({ type: 'substitute', outId: x.app.id, inId: null } as Command)
  const o = (1 - f.side) as 0 | 1, S = m.sides[o]
  S.subs = WM161.max
  hurtLater(m, o, S.xi[gkPlace(S)]!, 'injNoContact'); leaveNow(m)
}

export function seededMatches(pack: PackIndex, seed: string, k: number, n: number, keeperLost = 0): { key: string; page: PageMatch }[] {
  const s = createCareer(pack, { seed, userClubId: pack.league.clubIds[k % pack.league.clubIds.length], coach: coachOf(pack) }) as Session
  if ('error' in s) throw new Error(String((s as { error: string }).error))
  const ok = (cmd: Command) => { const r = applyCommand(s, cmd); if (!r.ok) throw new Error(`${seed} ${cmd.type}: ${r.rejection.code}`) }
  const answer = () => { for (const d of pendingDecisions(s)) if (d.kind === 'negotiation-reply') ok({ type: 'walk-away', negotiationId: d.negotiationId } as Command) }
  ok({ type: 'auto-complete-draft' } as Command)
  const out: { key: string; page: PageMatch }[] = []
  for (let guard = 0; out.length < n && guard < 400; guard++) {
    answer()
    const kind = s.world.phase.kind
    if (kind === 'matchday') {
      if (pendingDecisions(s).some((d) => d.kind === 'lineup-invalid')) ok({ type: 'auto-pick-lineup', rotation: false } as Command)
      ok({ type: 'open-match' } as Command)
      if (keeperLost > 0) loseKeeper(s, ok, keeperLost)
      while (s.match) ok({ type: 'finish-match' } as Command)
      const v = runQuery(s, { type: 'match-state', from: 0, ended: true }) as MatchMinuteView
      const club = (id: number) => ({ name: `Club ${id}`, shortName: `C${id}`, realName: null, primaryColour: 'white', secondaryColour: 'black' })
      const key = `${seed}-${v.competition}-${v.fixture}`
      const page = matchHead(v, [club(v.homeId), club(v.awayId)], key, 1)
      page.rows = new PitchFeed(createCommentary(key)).add(v, true)
      out.push({ key, page })
    } else if (kind === 'summer-window' || kind === 'winter-window') ok({ type: 'advance-window-day' } as Command)
    else break
  }
  return out
}

/** The standalone page with `pages` as its matches, as HOST.take gives the hosted page its match: the kits chosen from the two clubs', each clone's look from his name and legend; no web fonts. */
function writePage(pages: PageMatch[], file: string) {
  const matches = pages.map((x) => { const { kit, ref } = matchKit(x.clubs[0], x.clubs[1]); return { ...x, kit, ref, apps: x.apps.map((l) => l.map((ap) => ({ ...ap, look: lookOf(ap.c, ap.lv) }))) } })
  fs.writeFileSync(file, assemblePage({ matches, colours: COLOURS }).replace(/<link[^>]+fonts\.(googleapis|gstatic)\.com[^>]*>/g, ''))
}

/** UI-2501: each goal from play of a match made an own goal of the clone who marked the one on the ball, as the engine records one. */
function goalsAsOwn(page: PageMatch) {
  type Act = { k: string; s: number; how?: string; b?: RestartRef | null; sh?: RestartRef | null; x?: RestartRef | null; og?: RestartRef }
  for (const r of page.rows) for (const a of r.acts as unknown as Act[]) {
    if (a.k !== 'goal' || !a.b || a.b[0] === a.s || a.how === 'penalty' || a.how === 'free-kick') continue
    a.k = 'own-goal'; a.og = a.b; a.x = a.x ?? a.sh; a.sh = null
  }
}

/** The page the e2e rows play (UI-448, UI-451, UI-456, UI-476): the first `matchdays` followed matches of each career seed:club of `--seeds`. */
function pagesMode() {
  const out = path.resolve(arg('out', path.join(os.tmpdir(), 'match-scan-pages'))), md = Number(arg('matchdays', '1')), lost = Number(arg('keeper-lost', '0'))
  fs.mkdirSync(out, { recursive: true })
  const pack = loadPack()
  // seed:club:n takes that career's n-th followed match alone, after the n − 1 before it are played
  const list = arg('seeds', '').split(',').filter(Boolean).flatMap((x) => { const [seed, k, only] = x.split(':'); return only ? seededMatches(pack, seed, Number(k), Number(only), lost).slice(Number(only) - 1) : seededMatches(pack, seed, Number(k), md, lost) })
  if (process.argv.includes('--goals-as-own')) for (const x of list) goalsAsOwn(x.page)
  writePage(list.map((x) => x.page), path.join(out, 'matches.html'))
  fs.writeFileSync(path.join(out, 'matches.json'), JSON.stringify(list.map((x) => x.key)))
}

// what the scan uses of Playwright's Chromium, from the game's own install
type Pw = { launch(o: { args: string[] }): Promise<PwBrowser> }
type PwBrowser = { newContext(o: { viewport: { width: number; height: number }; deviceScaleFactor: number }): Promise<PwContext>; close(): Promise<void> }
type PwContext = { newPage(): Promise<PwPage>; close(): Promise<void> }
type PwPage = { on(ev: 'pageerror', f: (e: Error) => void): void; goto(url: string, o?: { timeout: number }): Promise<unknown>; evaluate(js: string): Promise<unknown> }
function chromium(): Pw {
  const req = createRequire(path.join(ROOT, 'game/package.json'))
  return (req('@playwright/test') as { chromium: Pw }).chromium
}

/** Plays the probe on each match of `pages`, in batches of `per` matches to a page. */
async function probe(pages: { key: string; page: PageMatch }[], per: number, workers: number, tmp: string, log: (s: string) => void) {
  const browser = await chromium().launch({ args: ['--mute-audio'] })
  const out: unknown[] = new Array(pages.length)
  const starts: number[] = []; for (let b = 0; b < pages.length; b += per) starts.push(b)
  // every batch's page is written before the first is played, so the page is read once, at the start, and may change while the scan runs
  for (const b of starts) writePage(pages.slice(b, b + per).map((x) => x.page), path.join(tmp, `scan-${b}.html`))
  const worker = async () => {
    for (let b = starts.shift(); b !== undefined; b = starts.shift()) {
      const batch = pages.slice(b, b + per)
      const file = path.join(tmp, `scan-${b}.html`)
      const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1 })
      const page = await ctx.newPage()
      page.on('pageerror', (e) => log(`page error: ${e.message}`))
      await page.goto(`file://${file}`, { timeout: 600_000 }) // a page of many matches loads slowly on a busy machine
      if (process.argv.includes('--touches')) await page.evaluate('window.KEEP_TOUCHES = true') // every start and turn, the played ones too
      for (let i = 0; i < batch.length; i++) {
        const t0 = Date.now()
        const r = (await page.evaluate(`(${PROBE})(${i})`)) as Record<string, unknown>
        r.key = batch[i].key
        out[b + i] = r
        log(`${batch[i].key}: ${(r.passes as unknown[]).length} passes, ${(r.kicks as unknown[]).length} starts with nobody near, ${(r.chests as unknown[]).length} chest controls, ${(r.dribs as unknown[]).length} won dribbles (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
      }
      await ctx.close()
      fs.rmSync(file)
    }
  }
  try { await Promise.all(Array.from({ length: workers }, worker)) } finally { await browser.close() }
  return out
}

/** The restart probe on each match of `pages`, one Chromium page at a time, in batches of `per` matches to a page. */
async function pageRestarts(pages: { key: string; page: PageMatch }[], per: number, tmp: string, log: (s: string) => void): Promise<(ProbeRestart & { key: string })[]> {
  const browser = await chromium().launch({ args: ['--mute-audio'] })
  const out: (ProbeRestart & { key: string })[] = []
  try {
    for (let b = 0; b < pages.length; b += per) {
      const batch = pages.slice(b, b + per)
      const file = path.join(tmp, `restarts-${b}.html`)
      writePage(batch.map((x) => x.page), file)
      const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1 })
      const page = await ctx.newPage()
      page.on('pageerror', (e) => log(`page error: ${e.message}`))
      await page.goto(`file://${file}`, { timeout: 600_000 })
      for (let i = 0; i < batch.length; i++) {
        const t0 = Date.now()
        const r = (await page.evaluate(`(${RESTART_PROBE})(${i})`)) as ProbeRestart[]
        for (const x of r) out.push({ ...x, key: batch[i].key })
        log(`${batch[i].key}: ${r.length} restarts, ${r.filter((x) => x.bad).length} drawn back to the taker (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
      }
      await ctx.close()
      fs.rmSync(file)
    }
  } finally { await browser.close() }
  return out
}

/** The own-goal probe on each match of `pages`, one Chromium page at a time, in batches of `per` matches to a page. */
async function pageOwnGoals(pages: { key: string; page: PageMatch }[], per: number, tmp: string, log: (s: string) => void): Promise<(ProbeOwnGoal & { key: string })[]> {
  const browser = await chromium().launch({ args: ['--mute-audio'] })
  const out: (ProbeOwnGoal & { key: string })[] = []
  try {
    for (let b = 0; b < pages.length; b += per) {
      const batch = pages.slice(b, b + per)
      const file = path.join(tmp, `own-goals-${b}.html`)
      writePage(batch.map((x) => x.page), file)
      const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1 })
      const page = await ctx.newPage()
      page.on('pageerror', (e) => log(`page error: ${e.message}`))
      await page.goto(`file://${file}`, { timeout: 600_000 })
      for (let i = 0; i < batch.length; i++) {
        const t0 = Date.now()
        const r = (await page.evaluate(`(${OG_PROBE})(${i})`)) as ProbeOwnGoal[]
        for (const x of r) out.push({ ...x, key: batch[i].key })
        log(`${batch[i].key}: ${r.length} own goals, ${r.filter((x) => x.bad.length).length} with a fault (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
      }
      await ctx.close()
      fs.rmSync(file)
    }
  } finally { await browser.close() }
  return out
}

/** The deflection probe on each match of `pages`, one Chromium page at a time, in batches of `per` matches to a page. */
async function pageDeflections(pages: { key: string; page: PageMatch }[], per: number, tmp: string, log: (s: string) => void): Promise<(ProbeDeflection & { key: string })[]> {
  const browser = await chromium().launch({ args: ['--mute-audio'] })
  const out: (ProbeDeflection & { key: string })[] = []
  try {
    for (let b = 0; b < pages.length; b += per) {
      const batch = pages.slice(b, b + per)
      const file = path.join(tmp, `deflections-${b}.html`)
      writePage(batch.map((x) => x.page), file)
      const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1 })
      const page = await ctx.newPage()
      page.on('pageerror', (e) => log(`page error: ${e.message}`))
      await page.goto(`file://${file}`, { timeout: 600_000 })
      for (let i = 0; i < batch.length; i++) {
        const t0 = Date.now()
        const r = (await page.evaluate(`(${DEFLECT_PROBE})(${i})`)) as ProbeDeflection[]
        for (const x of r) out.push({ ...x, key: batch[i].key })
        log(`${batch[i].key}: ${r.length} deflected shots, ${r.filter((x) => x.bad.length).length} with a fault (${((Date.now() - t0) / 1000).toFixed(1)} s)`)
      }
      await ctx.close()
      fs.rmSync(file)
    }
  } finally { await browser.close() }
  return out
}

// ── the counts ───────────────────────────────────────────────────────────────────────────────────
const GKZ = 15, LINE = (z: number) => (z === GKZ ? 0 : Math.floor(z / 3) + 1), LANE = (z: number) => z % 3
type Act = { k: string; s: number; z: number; ts: number; tz: number; a: [number, number] | null }
export function engineCounts(pages: PageMatch[]) {
  const c: Record<string, number> = { moves: 0, frontMoves: 0, frontToDF: 0, frontToDM: 0, frontToDFbyFW: 0, wideDFMoves: 0, wideDFtoGK: 0, wideDFtoCDF: 0, wideDFtoFar: 0 }
  for (const p of pages) for (const r of p.rows) for (const a0 of r.acts) {
    const a = a0 as unknown as Act
    if (a.k !== 'keep' || a.ts !== a.s || a.z === GKZ) continue
    c.moves++
    const l = LINE(a.z), tl = LINE(a.tz)
    if (l === 5) {
      c.frontMoves++
      if (tl <= 1) { c.frontToDF++; const slot = a.a ? p.slots[a.a[0]][p.apps[a.a[0]][a.a[1]].i] : ''; if (slot.endsWith('FW')) c.frontToDFbyFW++ }
      else if (tl === 2) c.frontToDM++
    }
    if (l === 1 && LANE(a.z) !== 1) {
      c.wideDFMoves++
      if (a.tz === GKZ) c.wideDFtoGK++; else if (a.tz === 1) c.wideDFtoCDF++; else if (a.tz === 2 - LANE(a.z)) c.wideDFtoFar++
    }
  }
  return c
}
type RestartRef = [number, number] | null
type RestartAct = { k: string; s: number; z: number; ts: number; tz: number; a: RestartRef; b: RestartRef; sh: RestartRef; sp?: string; by?: RestartRef; out?: string; dl?: string; re?: string; rs?: boolean; rb?: boolean; ww?: boolean; how?: string }
type RestartRow = { t: number; p: number; acts: RestartAct[]; ev: { k: string; n: number }[] }
/**
 * In the engine's actions (the page records), how often each restart's taker is the next to play the ball. "Taker next" means
 * the next to play the ball after the action, when his side keeps it, is the taker: a shooter he sets up being himself, or his side's
 * next ordinary action with him as the clone in control. `cases` lists each one: the match, the minute, the kind, the taker and the next.
 */
export function engineRestarts(pages: { key: string; page: PageMatch }[]): { counts: Record<string, number>; cases: string[] } {
  const same = (x: RestartRef | undefined, y: RestartRef | undefined) => !!x && !!y && x[0] === y[0] && x[1] === y[1]
  const KO_ZONE = 7
  const c: Record<string, number> = {}
  const inc = (k: string) => { c[k] = (c[k] ?? 0) + 1 }
  const cases: string[] = []
  for (const { key, page } of pages) {
    const seq: { a: RestartAct; row: RestartRow; n: number; ko: boolean }[] = []
    let ko = true
    for (const row0 of page.rows) {
      const row = row0 as unknown as RestartRow
      const kick = row.ev.some((e) => e.k === 'second-half' || e.k === 'extra-time' || e.k === 'extra-second')
      if (kick) ko = true
      row.acts.forEach((a, n) => {
        seq.push({ a, row, n, ko: ko && !a.sp })
        ko = a.k === 'goal' || a.k === 'own-goal'
      })
    }
    for (let i = 0; i < seq.length; i++) {
      const { a, row, ko: isKo } = seq[i], nx = seq[i + 1]?.a
      const tag = `${key} ${row.t}'${row.p ? '+' + row.p : ''}`
      // the next to play the ball after the act, when his side keeps it: the shooter, else the next act's clone in control
      const nextOf = (x: RestartAct): RestartRef => (x.sh ? x.sh : x.k === 'keep' && x.ts === x.s && nx && nx.s === x.s && !nx.sp && !nx.rs && !nx.rb ? nx.a : null)
      if (isKo && a.z === KO_ZONE) {
        inc('kick-off')
        // the page's kick-off taker is the act's clone in control; his next touch: a shot by himself, or the next act when he keeps it
        const nxt = a.sh ? a.sh : a.k === 'keep' && a.ts === a.s && nx && nx.s === a.s && !nx.sp ? nx.a : null
        if (same(nxt, a.a)) { inc('kick-off: taker next'); cases.push(`${tag} kick-off ${a.k} taker ${a.a} next ${nxt}`) }
        continue
      }
      if (!a.sp) continue
      const kind = a.sp === 'free-kick' ? `free-kick ${a.out ?? 'deep'}` : a.sp
      inc(kind)
      if (a.sp === 'throw-in') {
        if (same(a.a, a.by)) {
          inc(`${kind}: taker in control`)
          const n2 = nextOf(a)
          if (same(n2, a.by)) { inc(`${kind}: taker in control and next`); cases.push(`${tag} ${kind} ${a.k} taker ${a.by} in control, next ${n2}`) }
        }
        continue
      }
      if (a.sp === 'penalty' || (a.sp === 'free-kick' && a.out === 'shot')) {
        // the taker's shot: off the woodwork, struck again at once by him, or played on by his side's next act with him in control
        const n1 = seq[i + 1]?.a
        if (a.ww && n1) {
          inc(`${kind}: woodwork`)
          const n2 = n1.rb ? n1.sh : null
          if (same(n2, a.by ?? a.a)) { inc(`${kind}: woodwork, taker strikes the rebound`); cases.push(`${tag} ${kind} woodwork rebound by taker`) }
          if (a.re === 'attack' && n1.s === a.s && same(n1.a, a.by ?? a.a)) { inc(`${kind}: woodwork, taker in control after`); cases.push(`${tag} ${kind} woodwork attack taker in control`) }
        }
        continue
      }
      const taker = a.by ?? a.a
      let nxt: RestartRef = null
      if (a.sp === 'corner' || (a.sp === 'free-kick' && a.out === 'cross')) nxt = a.sh ? a.sh : a.dl === 'recycled' && nx && nx.s === a.s && !nx.sp ? nx.a : null
      else nxt = nextOf(a)
      if (!same(a.a, taker)) inc(`${kind}: in control not taker`)
      if (same(nxt, taker)) { inc(`${kind}: taker next`); cases.push(`${tag} ${kind} ${a.k}${a.dl ? ' ' + a.dl : ''} taker ${taker} next ${nxt}`) }
    }
  }
  return { counts: c, cases }
}
/** The page's counts a match: the passes the rows flag (UI-451, those the engine played as a mistake apart), the balls on the ground that leave with nobody near (UI-448) and the chest controls on a ball below the waist (UI-456). */
export function pageCounts(res: ProbeResult[]) {
  const c: Record<string, number> = { passes: 0, kept: 0, back: 0, backMistake: 0, box: 0, boxMistake: 0, unplayed: 0, chests: 0, lowChests: 0, chestCatches: 0, chestCatchLow: 0 }
  const byKind: Record<string, number> = {}
  for (const r of res) {
    for (const p of r.passes) {
      c.passes++
      if (kept(p)) c.kept++
      const k = passKind(p)
      if (k) { c[k]++; if (p.act?.mk) c[`${k}Mistake`]++ }
    }
    for (const k of unplayedBalls(r)) { c.unplayed++; const kind = `${k.ev} ${k.seg.split('+')[0]}`; byKind[kind] = (byKind[kind] ?? 0) + 1 }
    c.chests += r.chests.length; c.lowChests += lowChests(r).length
    for (const k of r.catches) { c.chestCatches++; if (k.at !== null && k.at < r.WAIST) c.chestCatchLow++ }
  }
  return { c, byKind }
}
const perMatch = (c: Record<string, number>, n: number) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, `${v} (${(v / n).toFixed(3)}/match)`]))

async function sample(n: number, md: number, out: string, log: (s: string) => void) {
  const recFile = path.join(out, 'records.json')
  if (fs.existsSync(recFile) && process.argv.includes('--reuse')) return JSON.parse(fs.readFileSync(recFile, 'utf8')) as { key: string; page: PageMatch }[]
  const pack = loadPack()
  const pages: { key: string; page: PageMatch }[] = []
  for (let c = 0; pages.length < n; c++) { pages.push(...seededMatches(pack, `scan-${c + 1}`, c, Math.min(md, n - pages.length))); log(`engine: ${pages.length} matches`) }
  fs.writeFileSync(recFile, JSON.stringify(pages))
  return pages
}

async function scan() {
  const n = Number(arg('matches', '200')), per = Number(arg('per', '10')), md = Number(arg('matchdays', '10'))
  const out = path.resolve(arg('out', path.join(os.tmpdir(), 'match-scan')))
  fs.mkdirSync(out, { recursive: true })
  const log = (s: string) => { fs.appendFileSync(path.join(out, 'scan.log'), s + '\n'); console.log(s) }
  const pages = await sample(n, md, out, log)
  const eng = engineCounts(pages.map((x) => x.page))
  log(`engine, ${pages.length} matches: ${JSON.stringify(perMatch(eng, pages.length))}`)
  const res = await probe(pages, per, Number(arg('workers', '1')), out, log) as ProbeResult[]
  fs.writeFileSync(path.join(out, 'page.json'), JSON.stringify(res))
  const pc = pageCounts(res)
  log(`page, ${res.length} matches: ${JSON.stringify(perMatch(pc.c, res.length))}`)
  log(`page, kicks with no clone within 1.5 m by segment: ${JSON.stringify(pc.byKind)}`)
  log(`page, won dribbles: ${JSON.stringify(dribCounts(res))}`)
  const cc = carryCounts(res)
  log(`page, carries back more than 25 m: ${JSON.stringify(cc)}`)
  const sc = stillCounts(res)
  log(`page, nothing drawn and runs back: ${JSON.stringify(sc)}`)
  printRules(res, log)
  fs.writeFileSync(path.join(out, 'counts.json'), JSON.stringify({ matches: pages.length, engine: eng, page: pc, carries: cc, still: sc }, null, 1))
}

/** Over the scan's sample of followed matches, each restart's taker against the next to play the ball, in the engine's actions and on the match page. */
async function restartsMode() {
  const n = Number(arg('matches', '200')), md = Number(arg('matchdays', '10')), per = Number(arg('per', '10'))
  const out = path.resolve(arg('out', path.join(os.tmpdir(), 'match-scan-restarts')))
  fs.mkdirSync(out, { recursive: true })
  const log = (s: string) => { fs.appendFileSync(path.join(out, 'restarts.log'), s + '\n'); console.log(s) }
  const pages = await sample(n, md, out, log)
  const eng = engineRestarts(pages)
  const engCounts = Object.fromEntries(Object.entries(eng.counts).sort((a, b) => a[0].localeCompare(b[0])))
  log(`engine, ${pages.length} matches: ${JSON.stringify(engCounts)}`)
  for (const l of eng.cases) log(`engine case: ${l}`)
  const res = await pageRestarts(pages, per, out, log)
  const pc: Record<string, number> = {}
  for (const r of res) { pc[r.kind] = (pc[r.kind] ?? 0) + 1; if (r.bad) pc[`${r.kind}: drawn back to the taker`] = (pc[`${r.kind}: drawn back to the taker`] ?? 0) + 1 }
  for (const k of Object.keys(pc)) if (!k.includes(': drawn back to the taker') && pc[`${k}: drawn back to the taker`] === undefined) pc[`${k}: drawn back to the taker`] = 0
  const pageCounts = Object.fromEntries(Object.entries(pc).sort((a, b) => a[0].localeCompare(b[0])))
  log(`page, ${pages.length} matches: ${JSON.stringify(pageCounts)}`)
  const pageCases: string[] = []
  for (const r of res) if (r.bad) {
    const line = `${r.key} ${r.t}'${r.p ? '+' + r.p : ''} ${r.kind} mode ${r.mode} ${r.slot} ${r.how} via ${r.seg} act ${r.act}`
    pageCases.push(line)
    log(`page case: ${line}`)
  }
  fs.writeFileSync(path.join(out, 'restarts.json'), JSON.stringify({ matches: pages.length, engine: { counts: engCounts, cases: eng.cases }, page: { counts: pageCounts, cases: pageCases } }, null, 1))
}

type OwnAct = { k: string; s: number; how?: string; sh?: RestartRef; og?: RestartRef }
/** Over the scan's sample of followed matches, each own goal as the engine's actions hold it and as the match page draws and names its author. */
async function ownGoalsMode() {
  const n = Number(arg('matches', '200')), md = Number(arg('matchdays', '10')), per = Number(arg('per', '10'))
  const out = path.resolve(arg('out', path.join(os.tmpdir(), 'match-scan-own-goals')))
  fs.mkdirSync(out, { recursive: true })
  const log = (s: string) => { fs.appendFileSync(path.join(out, 'own-goals.log'), s + '\n'); console.log(s) }
  const pages = await sample(n, md, out, log)
  const eng = { goals: 0, ownGoals: 0, ownGoalsWithOg: 0, ownGoalsWithSh: 0 }
  const byHow: Record<string, number> = {}
  for (const { page } of pages) for (const r of page.rows) for (const a0 of r.acts) {
    const a = a0 as unknown as OwnAct
    if (a.k === 'goal') eng.goals++
    else if (a.k === 'own-goal') {
      eng.ownGoals++
      if (a.og) eng.ownGoalsWithOg++
      if (a.sh) eng.ownGoalsWithSh++
      const how = a.how ?? 'none'
      byHow[how] = (byHow[how] ?? 0) + 1
    }
  }
  log(`engine, ${pages.length} matches: ${JSON.stringify(eng)} by how ${JSON.stringify(byHow)}`)
  const own = pages.filter(({ page }) => page.rows.some((r) => r.acts.some((a0) => (a0 as unknown as OwnAct).k === 'own-goal')))
  const res = own.length ? await pageOwnGoals(own, per, out, log) : []
  for (const r of res) log(`own goal: ${r.key} ${r.t}'${r.p ? '+' + r.p : ''} how ${r.how ?? 'none'} author ${r.author ?? 'none'} touch ${r.touch ?? 'none'} dTouch ${r.dTouch ?? 'none'} bad ${r.bad.join(', ') || 'none'}`)
  const bad: Record<string, number> = {}
  for (const r of res) for (const b of r.bad) bad[b] = (bad[b] ?? 0) + 1
  const clean = res.filter((r) => r.bad.length === 0).length
  log(`own goals: ${res.length} in ${own.length} matches, ${clean} with none bad, bad ${JSON.stringify(bad)}`)
  fs.writeFileSync(path.join(out, 'own-goals.json'), JSON.stringify({ matches: pages.length, matchesWithOwnGoal: own.length, engine: { counts: eng, byHow }, page: { ownGoals: res.length, clean, bad, cases: res } }, null, 1))
}

type DeflectAct = { k: string; s: number; re?: string; ww?: boolean; oo?: string; rd?: string; sp?: string; how?: string; rb?: boolean }
/** Over the scan's sample of followed matches, each shot that won a corner as the engine's actions hold it and as the match page draws and tells it. */
async function deflectionsMode() {
  const n = Number(arg('matches', '200')), md = Number(arg('matchdays', '10')), per = Number(arg('per', '10'))
  const out = path.resolve(arg('out', path.join(os.tmpdir(), 'match-scan-deflections')))
  fs.mkdirSync(out, { recursive: true })
  const log = (s: string) => { fs.appendFileSync(path.join(out, 'deflections.log'), s + '\n'); console.log(s) }
  const pages = await sample(n, md, out, log)
  const eng = { total: 0, woodwork: 0, penalty: 0, freeKick: 0, header: 0, oneOnOne: 0, roundedShot: 0, rebound: 0, blocked: 0, roundedCorner: 0 }
  for (const { page } of pages) for (const r of page.rows) for (const a0 of r.acts) {
    const a = a0 as unknown as DeflectAct
    const wideCorner = a.k === 'wide' && a.re === 'corner', blockedCorner = a.k === 'blocked' && a.re === 'corner', roundedCorner = a.rd === 'corner'
    if (!wideCorner && !blockedCorner && !roundedCorner) continue
    eng.total++
    if (wideCorner) {
      if (a.ww) eng.woodwork++
      if (a.sp === 'penalty' || a.how === 'penalty') eng.penalty++
      if (a.sp === 'free-kick' || a.how === 'free-kick') eng.freeKick++
      if (a.how === 'header') eng.header++
      if (a.oo === 'shot') eng.oneOnOne++
      if (a.rd === 'shot') eng.roundedShot++
      if (a.rb) eng.rebound++
    }
    if (blockedCorner) eng.blocked++
    if (roundedCorner) eng.roundedCorner++
  }
  log(`engine, ${pages.length} matches: ${JSON.stringify(eng)}`)
  const def = pages.filter(({ page }) => page.rows.some((r) => r.acts.some((a0) => { const a = a0 as unknown as DeflectAct; return ((a.k === 'wide' || a.k === 'blocked') && a.re === 'corner') || a.rd === 'corner' })))
  const res = def.length ? await pageDeflections(def, per, out, log) : []
  for (const r of res) log(`deflection: ${r.key} ${r.t}'${r.p ? '+' + r.p : ''} k ${r.k} ww ${r.ww} oo ${r.oo ?? 'none'} rd ${r.rd ?? 'none'} sp ${r.sp ?? 'none'} how ${r.how ?? 'none'} toucher ${r.toucher ?? 'none'} gk ${r.gk} side ${r.side ?? 'none'} d ${r.d ?? 'none'} cross ${r.cross ?? 'none'} sideOk ${r.sideOk} vmax ${r.vmax} told ${r.told} bad ${r.bad.join(', ') || 'none'} | ${r.text}`)
  const bad: Record<string, number> = {}
  for (const r of res) for (const b of r.bad) bad[b] = (bad[b] ?? 0) + 1
  const clean = res.filter((r) => r.bad.length === 0).length
  log(`deflections: ${res.length} in ${def.length} matches, ${clean} with none bad, bad ${JSON.stringify(bad)}`)
  fs.writeFileSync(path.join(out, 'deflections.json'), JSON.stringify({ matches: pages.length, matchesWithDeflections: def.length, engine: eng, page: { deflections: res.length, clean, bad, cases: res } }, null, 1))
}

/** The rules for a pass (UI-476): a forward's pass back, a full-back's pass across the own box, a switch of play, each a match with its breakdown. */
function printRules(res: ProbeResult[], log: (s: string) => void = console.log) {
  const rc = ruleCounts(res), n = res.length
  for (const [k, v] of Object.entries(rc)) log(`rules ${k}: ${Object.entries(v).sort((a, b) => a[0].localeCompare(b[0])).map(([s, c]) => `${s} ${c} (${(c / n).toFixed(3)})`).join('; ')}`)
  log(`rules, ${n} matches`)
}

// ── the audit: the page's patterns read again from a scan's page.json, broken down by the engine's move ───────────────────
type Pt = { x: number; y: number }
function analyse(dir: string) {
  const res = JSON.parse(fs.readFileSync(path.join(dir, 'page.json'), 'utf8')) as ProbeResult[]
  const n = res.length, W = 68, CX = 34, BOX_W = 20.15, BOX_D = 14.9, GOAL_W = 8.8
  const tally = new Map<string, number>(), add = (k: string) => tally.set(k, (tally.get(k) ?? 0) + 1)
  const mv = (a: ProbeAct | null) => (a ? `${a.k}${a.ts === a.s ? '' : '>other'} ${['GK', 'DF', 'DM', 'MF', 'AM', 'FW'][LINE(a.z)]}→${['GK', 'DF', 'DM', 'MF', 'AM', 'FW'][LINE(a.tz)]}${a.ts === a.s && LINE(a.z) === 1 && LANE(a.z) !== 1 ? (a.tz === GKZ ? '' : a.tz === 1 ? ' (centre)' : a.tz === 2 - LANE(a.z) ? ' (far flank)' : ' (same flank)') : ''}` : 'none')
  for (const r of res) {
    const H = r.H, depth = (s: number, p: Pt) => Math.abs(p.y - (s === 0 ? H : 0))
    const along = (a: Pt, b: Pt, f: (p: Pt) => boolean) => { for (let k = 0; k <= 40; k++) { const p = { x: a.x + (b.x - a.x) * k / 40, y: a.y + (b.y - a.y) * k / 40 }; if (f(p)) return true } return false }
    for (const p of r.passes) {
      if (p.s < 0 || !p.mate) continue
      const d0 = depth(p.s, p.from) / H, d1 = depth(p.s, p.to) / H
      // a ball the side kept (its own move or restart); a ball the other side lost or cleared is drawn from that side's foot
      if (!p.act || p.act.ts !== p.s || p.act.s !== p.s || p.type.includes(':clear')) { if (d0 >= .8 && d1 < .5) add(`frontBack, the other side's ball | ${mv(p.act)}${p.type.includes(':clear') ? ' clear' : ''}`); continue }
      if (d0 >= .8 && d1 < .5) {
        add('frontBack'); add(`frontBack | ${mv(p.act)}`); if (d1 < 1 / 3) add('frontBack to own third'); if (p.loft >= 1.5) add('frontBack lofted')
        if (depth(p.s, p.from) >= H - BOX_D && Math.abs(p.from.x - CX) <= BOX_W) { add('frontBack from the box'); if (d1 < 1 / 3) add('frontBack from the box to own third') }
      }
      if (d0 < .2 && Math.abs(p.from.x - CX) > BOX_W && (p.crossBox || p.endBox)) {
        if (p.keeper) { add('wideToKeeper'); continue }
        add('wideBox'); add(`wideBox | ${mv(p.act)}`)
        if (along(p.from, p.to, (q) => Math.abs(q.x - CX) <= GOAL_W && depth(p.s, q) <= BOX_D)) add('wideBox in front of goal')
        if ((p.from.x < CX) !== (p.to.x < CX) && Math.abs(p.to.x - CX) > BOX_W) add('wideBox switch to the far flank')
        if (p.loft >= 1.5) add('wideBox lofted')
      }
      if (p.recvGap !== null && p.recvGap > 3) add('noMate')
      if (p.byKeeper && p.endBox && !p.keeper && p.oppOnRecv !== null && p.oppOnRecv < 2) add('gkMarked')
    }
    for (const k of r.kicks) {
      if (k.h >= 1.5) { add(`turn in the air or hands | ${k.ev} ${k.seg.split('+')[0]}`); continue }
      add('turn on the ground'); add(`turn on the ground | ${k.ev} ${k.seg.split('+')[0]} (from ${k.atSeg.split('+')[0]})`)
      add(`turn on the ground d ${k.d < 3 ? '1.5–3' : k.d < 6 ? '3–6' : '6+'} m`)
    }
    for (const c of r.chests) {
      add('chest control'); if (c.start < r.WAIST) add('chest control start below waist'); if (c.full !== null && c.full < r.WAIST) add('chest control full below waist')
      if (c.lowFrames > 0) add('chest control held below waist'); if (c.maxH < r.WAIST) add('chest control never above waist')
      if (c.start < r.WAIST || (c.full !== null && c.full < r.WAIST) || c.lowFrames > 0) add('chest control any below waist')
    }
    for (const c of r.catches) { add('keeper chest catch'); if (c.at !== null && c.at < r.WAIST) add('keeper chest catch below waist') }
  }
  void W
  for (const [k, v] of [...tally].sort((a, b) => a[0].localeCompare(b[0]))) console.log(`${k}\t${v}\t${(v / n).toFixed(3)}/match`)
  console.log(`matches\t${n}`)
}

/** A scan's carries back more than 25 m: the counts, then one line each with its minute, slot, depths, nearest opponent, end and segments. */
function carriesMode(dir: string) {
  const res = JSON.parse(fs.readFileSync(path.join(dir, 'page.json'), 'utf8')) as ProbeResult[]
  for (const [k, v] of Object.entries(carryCounts(res)).sort((a, b) => a[0].localeCompare(b[0]))) console.log(`${k}\t${v}`)
  for (const r of res) for (const c of carriesBack(r)) {
    const segs = c.segs.map((s) => `${s.kind}[${s.act ? carryMove(s.act) : 'none'}] ${s.d0 === null ? '-' : s.d0}→${s.d1 === null ? '-' : s.d1}${s.told ? '*' : ''}${s.nextA && s.nextA[0] === c.by[0] && s.nextA[1] === c.by[1] ? '^' : ''}`).join(' | ')
    console.log(`${r.key}\t${c.t}'\t${c.slot}\t${c.d0} → ${c.top} → ${c.low} (${c.back})\t${c.oppMin}\t${c.oppRun}\t${c.end}\t${c.endSeg}\t${segs}`)
  }
}

/** A scan's stretches of live play longer than 3 s with nothing drawn: the counts, then one line each with its minute, seconds, the ball's way and net, and segments. */
function stillMode(dir: string) {
  const res = JSON.parse(fs.readFileSync(path.join(dir, 'page.json'), 'utf8')) as ProbeResult[]
  for (const [k, v] of Object.entries(stillCounts(res)).sort((a, b) => a[0].localeCompare(b[0]))) console.log(`${k}\t${v}`)
  for (const r of res) for (const x of idleStretches(r)) {
    const segs = x.segs.map((s) => `${s.kind}[${s.act ? carryMove(s.act) : 'none'}] ${s.d}s`).join(' | ')
    console.log(`${r.key}\t${x.t}'\t${x.tau0}s +${x.dur}s\t${x.len} → ${x.net} m\t${segs}`)
  }
}

const [mode, a1] = process.argv.slice(2)
const main = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (!main) { /* imported: the e2e rows use the probe and the counts */ }
else if (mode === 'scan') await scan()
else if (mode === 'restarts') await restartsMode()
else if (mode === 'own-goals') await ownGoalsMode()
else if (mode === 'deflections') await deflectionsMode()
else if (mode === 'pages') pagesMode()
else if (mode === 'analyse' && a1) analyse(a1)
else if (mode === 'rules' && a1) printRules(JSON.parse(fs.readFileSync(path.join(a1, 'page.json'), 'utf8')) as ProbeResult[])
else if (mode === 'carries' && a1) carriesMode(a1)
else if (mode === 'still' && a1) stillMode(a1)
else { console.error('usage: node scripts/match-scan.ts scan [--matches 200] [--out dir] | restarts [--matches 200] [--out dir] | own-goals [--matches 200] [--out dir] | deflections [--matches 200] [--out dir]'); process.exit(64) }
