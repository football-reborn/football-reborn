// The engine's gameplay values must equal docs/world-model.md: tables are compared cell by cell, and
// every other number in a WMn constant must appear in the text of rule WM-n.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { toStars } from '@football-reborn/contract'
import * as constants from '../src/constants.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const DOC = fs.readFileSync(path.join(ROOT, 'docs/world-model.md'), 'utf8')

// The section of rule WM-n: from its heading to the next rule or section heading.
function rule(n: number): string {
  const start = DOC.indexOf(`### WM-${n}: `)
  assert.ok(start >= 0, `WM-${n} missing from docs/world-model.md`)
  const rest = DOC.slice(start + 1)
  const end = rest.search(/\n##+ /)
  return end < 0 ? rest : rest.slice(0, end)
}
const valueOf = (n: number) => rule(n).split('\n- **Unit:**')[0]
// Every number of the text, and each written with thousands separators (5,000) also as one number.
const numbersIn = (text: string) => new Set([...text.matchAll(/\d+(?:\.\d+)?/g), ...text.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?/g)]
  .map((m) => Number(m[0].replaceAll(',', ''))))
function numbersOf(value: unknown): number[] {
  if (typeof value === 'number') return [value]
  if (Array.isArray(value)) return value.flatMap(numbersOf)
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => [...(/^\d+$/.test(k) ? [Number(k)] : []), ...numbersOf(v)])
  return []
}
const tableRows = (n: number) => valueOf(n).split('\n').filter((l) => l.trim().startsWith('|') && !/^\s*\|\s*-/.test(l))
  .map((l) => l.trim().slice(1, -1).split('|').map((c) => c.trim()))

test('every number in a WMn constant appears in the value of rule WM-n', () => {
  const names = Object.keys(constants).filter((k) => /^WM\d+$/.test(k))
  assert.ok(names.length > 0)
  for (const name of names) {
    const doc = numbersIn(valueOf(Number(name.slice(2))))
    for (const x of numbersOf((constants as Record<string, unknown>)[name])) {
      assert.ok(doc.has(Math.abs(x)), `${name}: ${x} does not appear in WM-${name.slice(2)}`)
    }
  }
})

test('WM-5 age curves equal the docs table', () => {
  const rows = tableRows(5).slice(1)
  assert.equal(rows.length, Object.keys(constants.WM5.curves).length)
  for (const [category, f16, plateau, decline] of rows) {
    const [from, to] = plateau.split('–').map(Number)
    assert.deepEqual(constants.WM5.curves[category as keyof typeof constants.WM5.curves], { f16: Number(f16), plateau: [from, to], decline: Number(decline) }, category)
  }
})

test('contract toStars follows the WM-1 formula for every value 0–255', () => {
  const { divisor, offset, halves, min, max } = constants.WM1
  for (let x = 0; x <= 255; x++) {
    assert.equal(toStars(x), Math.min(max, Math.max(min, Math.ceil(x / divisor + offset) / halves)), `x=${x}`)
  }
})

test('WM-13 age bands, WM-15 quota and the WM-37 splits equal the docs', () => {
  const bands = [...valueOf(13).matchAll(/(\d+)–(\d+) (\d+)%/g)].map((m) => ({ from: Number(m[1]), to: Number(m[2]), pct: Number(m[3]) }))
  assert.deepEqual(constants.WM13.bands, bands)
  const quota = /exactly (\d+) GK, (\d+) DEF, (\d+) MID and (\d+) FW/.exec(valueOf(15))!.slice(1).map(Number)
  assert.deepEqual(Object.values(constants.WM15.quota), quota)
  const split = /(\d+) GK \/ (\d+) DEF \/ (\d+) MID \/ (\d+) FW/.exec(valueOf(37))!.slice(1).map(Number)
  assert.deepEqual(Object.values(constants.WM37.split), split)
  const league = /each league takes (\d+) clones per rollover \((\d+) GK, (\d+) DEF, (\d+) MID, (\d+) FW\)/.exec(valueOf(37))!.slice(1).map(Number)
  assert.deepEqual([constants.WM37.league.perSeason, ...Object.values(constants.WM37.league.split)], league)
})

test('WM-20 proficiency factors equal the docs', () => {
  const pairs = [...valueOf(20).matchAll(/(\d) → (\d\.\d+)/g)].map((m) => [m[1], Number(m[2])])
  assert.deepEqual(constants.WM20.factor, Object.fromEntries(pairs))
})

test('WM-21 phase weights equal the docs table', () => {
  const rows = tableRows(21).slice(1)
  assert.equal(rows.length, Object.keys(constants.WM21.weights).length)
  for (const [phase, cell] of rows) {
    const weights = Object.fromEntries(cell.split(', ').map((p) => { const [a, w] = p.split(' '); return [a, Number(w)] }))
    assert.deepEqual(constants.WM21.weights[phase as keyof typeof constants.WM21.weights], weights, phase)
  }
})

test('WM-22 slot weights equal the docs, one entry per slot', () => {
  const doc: Record<string, number[]> = {}
  for (const m of valueOf(22).matchAll(/([A-Z]{2,3}(?:\/[A-Z]{3})?) \[([\d., ]+)\]/g)) {
    for (const slot of m[1].split('/')) doc[slot] = m[2].split(', ').map(Number)
  }
  assert.deepEqual(Object.fromEntries(Object.entries(constants.WM22.slots).map(([s, w]) => [s, [...w]])), doc)
  assert.equal(Object.keys(doc).length, 17)   // the 16 slots and the libero 
})

test('WM-18 formations equal the docs table, goalkeeper first', () => {
  const rows = tableRows(18).slice(1)   // formation, also called, slots after GK
  const doc = Object.fromEntries(rows.map((cells) => [cells[0], ['GK', ...cells[cells.length - 1].replaceAll('·', ' ').split(/\s+/).filter(Boolean)]]))
  assert.deepEqual(Object.fromEntries(Object.entries(constants.WM18.formations).map(([id, s]) => [id, [...s]])), doc)
})

test('WM-28 scorer slot weights equal the docs, one entry per slot', () => {
  const doc: Record<string, number> = {}
  const list = valueOf(28).split('`slotW`: ')[1].split('; ')[0]
  for (const m of list.matchAll(/([A-Z]{2,3}(?:\/[A-Z]{3})?) (\d+(?:\.\d+)?)/g)) for (const slot of m[1].split('/')) doc[slot] = Number(m[2])
  assert.deepEqual({ ...constants.WM28.slotWeights }, doc)
  assert.equal(Object.keys(doc).length, 17)   // the 16 slots and the libero 
})

test('WM-32 injury durations equal the docs table and sum to 1', () => {
  const [ranges, probs] = tableRows(32)
  const doc = ranges.slice(1).map((r, i) => {
    const [from, to = from] = r.split('–').map(Number)
    return { from, to, p: Number(probs[i + 1]) }
  })
  assert.deepEqual(constants.WM32.durations.map((d) => ({ ...d })), doc)
  assert.ok(Math.abs(doc.reduce((s, d) => s + d.p, 0) - 1) < 1e-12)
})

// "x up to age a, y at b–c, …, z from d" in a rule's value: [{ to, value }] bands and the last band.
function ageBands(n: number, lead: string): { bands: { to: number; value: number }[]; from: number; last: number } {
  const text = valueOf(n).split(lead)[1]
  const bands = [...text.matchAll(/(\d+(?:\.\d+)?) (?:up to age (\d+)|at \d+–(\d+))/g)].map((m) => ({ to: Number(m[2] ?? m[3]), value: Number(m[1]) }))
  const end = text.match(/(\d+(?:\.\d+)?) from (\d+)/)!
  return { bands, from: Number(end[2]), last: Number(end[1]) }
}

test('WM-70 baseline shares and WM-71 growth rates equal the docs, band by band', () => {
  const shares = ageBands(70, '`share` ')
  assert.deepEqual(constants.WM70.shares.map((b) => ({ to: b.to, value: b.share })), shares.bands)
  assert.deepEqual([constants.WM70.adultFrom, constants.WM70.adultShare], [shares.from, shares.last])
  const rates = ageBands(71, '`rate` ')
  assert.deepEqual(constants.WM71.rates.map((b) => ({ to: b.to, value: b.rate })), rates.bands)
  assert.deepEqual([constants.WM71.zeroFrom, 0], [rates.from, rates.last])
})

test('WM-147 classic numbers equal the docs table, row by row and in its order', () => {
  const rows = tableRows(147).slice(1).map(([slot, numbers]) => [slot, numbers.split(', ').map(Number)])
  assert.ok(rows.length > 0, 'WM-147 has no table')
  assert.deepEqual(Object.entries(constants.WM147.classic), rows)
})

test('WM-124 areas equal the country codes of the docs, area by area and in their order', () => {
  const v = valueOf(124)
  const codes = (name: string) => v.split(`${name} `)[1].split(';')[0].trim().split(' ')
  assert.deepEqual(constants.WM124.areas.map((a) => [...a]), [codes('Mare Nostrum takes'), codes('Oceanus'), codes('Septentrio')])
  assert.match(v, new RegExp(`each of the ${constants.WM124.leagues} leagues`))
})

test('WM-16 places before the draft and the rounds by role equal the docs (DEC-64)', () => {
  const [, gk, df, mf, fw] = valueOf(16).match(/(\d+) GK, (\d+) DEF, (\d+) MID and (\d+) FW/)!
  assert.deepEqual(constants.WM16.start, { P: Number(gk), D: Number(df), M: Number(mf), F: Number(fw) })
  const [, n, list] = valueOf(16).match(/runs (\d+) rounds by role, ((?:GK|DEF|MID|FW)(?:, (?:GK|DEF|MID|FW))*)/)!
  const role = { GK: 'P', DEF: 'D', MID: 'M', FW: 'F' } as const
  assert.deepEqual([...constants.WM16.rounds], list.split(', ').map((r) => role[r as keyof typeof role]))
  assert.equal(constants.WM16.rounds.length, Number(n))
  assert.match(valueOf(126), new RegExp(`in each of the ${constants.WM126.tieredRounds} rounds every Liga Prima club picks before every Liga Secunda club`))
})

test('WM-144 places per role equal the docs, GK DEF MID FW', () => {
  const [, gk, df, mf, fw] = valueOf(144).match(/(\d+) GK, (\d+) DEF, (\d+) MID and (\d+) FW/)!
  assert.deepEqual(constants.WM144.places, { P: Number(gk), D: Number(df), M: Number(mf), F: Number(fw) })
  assert.match(valueOf(144), new RegExp(`in ${constants.WM144.rounds} snake rounds`))
  assert.equal(Object.values(constants.WM144.places).reduce((s, x) => s + x, 0), constants.WM144.rounds)
})

// The chain's per-line lists of a rule: the numbers that follow `lead` up to the next semicolon or full stop, DF…FW.
const lineList = (n: number, lead: string) => valueOf(n).split(lead).at(-1)!.split(/[;.]\s/)[0].split(', ').map(Number)

test('WM-152, WM-168, WM-174…WM-176 per-line rates equal the docs, DF…FW', () => {
  assert.deepEqual([...constants.WM152.keep], [...valueOf(152).matchAll(/(?:DF|DM|MF|AM|FW) (0\.\d+)/g)].map((m) => Number(m[1])))
  assert.deepEqual([...constants.WM168.a], lineList(168, '`a` '))
  assert.deepEqual([...constants.WM168.b], lineList(168, '`b` '))
  assert.deepEqual([...constants.WM174.t1], lineList(174, '`t₁` '))
  assert.deepEqual([...constants.WM174.t2], lineList(174, '`t₂` '))
  assert.deepEqual([...constants.WM174.centre], lineList(174, '`centre` '))
  assert.deepEqual([...constants.WM174.wide], lineList(174, '`wide` '))
  assert.deepEqual([...constants.WM175.k1], lineList(175, '`k₁` '))
  assert.deepEqual([...constants.WM175.k2], lineList(175, '`k₂` '))
  assert.deepEqual([...constants.WM175.g], lineList(175, '`g` '))
  assert.deepEqual([...constants.WM176.o], valueOf(176).split('calibration: ')[1].split('. ')[0].split(', ').map(Number))
})

test('WM-209 C2 centre and C2 wide equal the docs tables', () => {
  const rows = tableRows(209), keys = Object.keys(constants.WM209.out)
  const parse = (title: string) => {
    const at = rows.findIndex((r) => r[0] === title)
    assert.ok(at >= 0, `${title} missing`)
    return rows.slice(at + 1, at + 1 + keys.length).map((r) => r.slice(1).map(Number))
  }
  assert.deepEqual(Object.keys(constants.WM209.outCentre), keys)
  assert.deepEqual(Object.keys(constants.WM209.outWide), keys)
  assert.deepEqual(Object.values(constants.WM209.outCentre), parse('C2 centre, a throw-in from the centre lane'))
  assert.deepEqual(Object.values(constants.WM209.outWide), parse('C2 wide, a throw-in from a wide lane'))
})

test('WM-155 chance and goal constants equal the docs, one entry per slot of the AM and FW lines', () => {
  const bySlot = (text: string) => {
    const out: Record<string, number> = {}
    for (const m of text.matchAll(/([LCR](?:AM|FW)(?:\/[LCR](?:AM|FW))?) (−?\d+(?:\.\d+)?)/g)) for (const s of m[1].split('/')) out[s] = Number(m[2].replace('−', '-'))
    return out
  }
  const [chance, goal] = valueOf(155).split('`c` ')
  assert.deepEqual({ ...constants.WM155.chance }, bySlot(chance.split('probability ')[1]))
  assert.deepEqual({ ...constants.WM155.c }, bySlot(goal.split(';')[0]))
})

// A table of docs/match-priors.md: the rows of numbers under the header row that starts with `header`.
const PRIORS_DOC = fs.readFileSync(path.join(ROOT, 'docs/match-priors.md'), 'utf8').split('\n')
function priorsTable(header: string): number[][] {
  const at = PRIORS_DOC.findIndex((l) => l.startsWith(header))
  assert.ok(at >= 0, `match-priors.md has no table headed ${header}`)
  const rows: number[][] = []
  for (let i = at + 2; i < PRIORS_DOC.length && PRIORS_DOC[i].startsWith('|'); i++) rows.push(PRIORS_DOC[i].split('|').slice(2, -1).map((c) => Number(c.trim())))
  return rows
}

test('WM-187 goal-kick constants equal the docs and follow the goal-kick table of docs/match-priors.md', () => {
  const v = valueOf(187), byLine = (lead: string) => [...v.split(lead)[1].split(/[;.]\s/)[0].matchAll(/(?:DF|DM|MF|AM|FW) (\d\.\d+)/g)].map((m) => Number(m[1]))
  assert.deepEqual([...constants.WM187.long], byLine('of the long kicks '))
  assert.deepEqual([...constants.WM187.short], byLine('of the short ones '))
  assert.deepEqual([...constants.WM187.won], byLine('the line\'s share '))
  const num = (x: string) => Number(x.replace('−', '-'))
  const [, cl, bl] = v.match(/`σ\((−?\d+\.?\d*) \+ (\d+\.?\d*) × x\)`/)!, [, cw, bw] = v.match(/by `(−?\d+\.?\d*) \+ (\d+\.?\d*) × x`/)!
  assert.deepEqual([constants.WM187.cLong, constants.WM187.bLong, constants.WM187.cWon, constants.WM187.bWon], [cl, bl, cw, bw].map(num))
  // The table's shares by landing line, GK … FW, the goalkeeper line counted in DF.
  const at = PRIORS_DOC.findIndex((l) => l.startsWith('| Line where the goal kick lands |'))
  assert.ok(at >= 0, 'match-priors.md has no goal-kick table')
  const [share, won] = [2, 3].map((k) => PRIORS_DOC[at + k].split('|').slice(2, -1).map((c) => Number(c.trim().replace('%', '')) / 100))
  const df = share[0] + share[1], long = share[3] + share[4] + share[5], short = df + share[2]
  const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.002, `${what}: ${a} vs ${b}`)
  ;[share[3], share[4], share[5]].forEach((x, i) => near(constants.WM187.long[i], x / long, `long row ${i}`))
  ;[df, share[2]].forEach((x, i) => near(constants.WM187.short[i], x / short, `short row ${i}`))
  ;[(share[0] * won[0] + share[1] * won[1]) / df, ...won.slice(2)].forEach((x, i) => near(constants.WM187.won[i], x, `received on line ${i + 1}`))
  for (const r of [constants.WM187.long, constants.WM187.short]) assert.ok(Math.abs(r.reduce((s, x) => s + x, 0) - 1) < 1e-9, `row ${r} sums to 1`)
})

test('PRIORS equals the tables of docs/match-priors.md', () => {
  assert.deepEqual(constants.PRIORS.lineMove.map((r) => [...r]), priorsTable('| From | GK |'))
  assert.deepEqual([constants.PRIORS.fwMove.centre, constants.PRIORS.fwMove.wide].map((r) => [...r]), priorsTable('| From the FW line | GK |'))
  assert.deepEqual(constants.PRIORS.laneMove.map((r) => [...r]), priorsTable('| From | Left |'))
  assert.deepEqual(constants.PRIORS.lostLine.map((r) => [...r]), priorsTable('| Losing line |'))
  const throwIn = priorsTable('| Out from |')
  assert.deepEqual(constants.PRIORS.throwIn.other.map((r) => [...r]), throwIn.map((r) => r.slice(0, 5)))
  assert.deepEqual(constants.PRIORS.throwIn.own.map((r) => [...r]), throwIn.map((r) => r.slice(5)))
  for (const t of [constants.PRIORS.lineMove, [constants.PRIORS.fwMove.centre, constants.PRIORS.fwMove.wide], constants.PRIORS.laneMove, constants.PRIORS.lostLine]) {
    for (const r of t) assert.ok(Math.abs(r.reduce((s, x) => s + x, 0) - 1) < 0.005, `row ${r} does not sum to 1`)
  }
})
