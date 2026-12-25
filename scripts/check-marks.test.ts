// The marks check fails on a competition with no mark, on an SVG that does not parse or carries text, a font or an
// image, on a piece that does not stand apart from what it lies on, and on an icon PNG of the wrong size; the committed marks pass.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { COMPETITION_COUNT, checkMarks, checkSvg, parseSvg } from './check-marks.ts'
import { COMPETITIONS, MARKS_DIR } from './marks.ts'

const svg = (body: string, attrs = 'viewBox="0 0 100 100"') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`
const field = '<path data-part="field" fill="#140f0c" fill-rule="evenodd" d="M0 0 L100 0 L100 100 L0 100 Z"/>'
const mark = (fill: string, d = 'M20 20 L80 20 L80 80 L20 80 Z') => `<path data-part="mark" fill="${fill}" fill-rule="evenodd" d="${d}"/>`
const whats = (fs: { what: string }[]) => fs.map((f) => f.what)

/** A copy of the committed marks in a temporary folder, with `drop` left out. */
function copy(drop: string[] = []): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marks-test-'))
  for (const f of fs.readdirSync(MARKS_DIR)) if (!drop.includes(f)) fs.copyFileSync(path.join(MARKS_DIR, f), path.join(dir, f))
  return dir
}

test('the world has 14 competitions and every one is named with a mark', () => {
  assert.equal(COMPETITION_COUNT, 14)
  assert.deepEqual(COMPETITIONS.map((c) => c.id), [...Array(14).keys()])
})

test('the committed marks and icon pass', () => {
  const res = checkMarks(MARKS_DIR)
  assert.deepEqual(res.failures, [])
  assert.equal(res.checked, 19)
})

test('a competition with no mark fails', () => {
  const res = checkMarks(MARKS_DIR, COMPETITIONS.filter((c) => c.id !== 13))
  assert.deepEqual(res.failures.map((f) => `${f.what} ${f.name}`), ['missing competition 13'])
  const dir = copy(['calix-oceani.svg', 'newspaper.svg'])
  try {
    assert.deepEqual(checkMarks(dir).failures.map((f) => `${f.what} ${f.name}`).sort(), ['missing Calix Oceani', 'missing newspaper.svg'])
  } finally { fs.rmSync(dir, { recursive: true }) }
})

test('an SVG that does not parse fails', () => {
  for (const bad of [
    svg(field + mark('#ffae2e')).replace('</svg>', ''),                   // not closed
    svg(field + '<path fill="#ffae2e" fill-rule="evenodd" d="M0 0 L1 1 Z>'), // unquoted end
    svg(field + mark('#ffae2e'), ''),                                      // no viewBox
    svg(field + mark('#ffae2e', 'M20 20 C40 40 60 60 80 80 Z')),          // a curve
    svg(field + mark('#ffae2e', 'M20 20 L80 20 L80 80')),                 // a ring not closed
    svg(field + mark('orange')),                                           // a named colour
    '<svg viewBox="0 0 100 100"><path/></svg><svg/>',                     // two roots
  ]) assert.deepEqual(whats(checkSvg('bad', bad)), ['parse'], bad)
  assert.doesNotThrow(() => parseSvg(svg(field + mark('#ffae2e'))))
})

test('text, a font, an image or a link fails', () => {
  for (const bad of ['<text x="1" y="1">FR</text>', '<image href="x.png" width="1" height="1"/>', '<style>@font-face{}</style>', '<use href="#a"/>'])
    assert.deepEqual(whats(checkSvg('bad', svg(field + bad))), ['forbidden'], bad)
  assert.deepEqual(whats(checkSvg('bad', svg(field.replace('<path ', '<path font-family="Saira" ')))), ['forbidden'])
})

test('a piece under 3:1 against what it lies on, or too small at 24 px, fails', () => {
  assert.deepEqual(whats(checkSvg('dim', svg(field + mark('#2b2119')))), ['contrast'])
  assert.deepEqual(whats(checkSvg('tiny', svg(field + mark('#ffae2e', 'M50 50 L56 50 L56 56 L50 56 Z')))), ['area'])
  assert.deepEqual(checkSvg('ok', svg(field + mark('#ffae2e'))), [])
})

test('an icon PNG missing or of the wrong size fails', () => {
  const dir = copy(['icon-192.png'])
  try {
    fs.copyFileSync(path.join(MARKS_DIR, 'icon-192.png'), path.join(dir, 'icon-512.png'))
    assert.deepEqual(checkMarks(dir).failures.map((f) => `${f.what} ${f.name}: ${f.detail}`), ['png icon-192.png: missing', 'png icon-512.png: 192 × 192, not 512 × 512'])
  } finally { fs.rmSync(dir, { recursive: true }) }
})
