// runtime-design §12.10: the sponsor's name printed on the pre-match shirt, its colours and its lines.
import assert from 'node:assert/strict'
import test from 'node:test'

import { COLOURS, type Kit } from '../pages/match/kits.mjs'
import {
  contrast, logoBackground, logoCrop, logoInk, logoKey, logoPlace, printColours, printLines,
} from '../src/components/shirt-print.ts'

const base: Kit = {
  shirt: COLOURS.white, p2: COLOURS.white, pat: 'plain', n: 3, trim: COLOURS.navy, sleeve: COLOURS.white,
  shorts: COLOURS.navy, socks: COLOURS.navy, mark: COLOURS.white, rim: '#0d0b16', label: '',
}
const kit = (over: Partial<Kit>): Kit => ({ ...base, ...over })
const measure = (text: string) => text.length
const chest = { width: 60, height: 26 }

test('contrast is the WCAG 2 ratio of two #rrggbb colours', () => {
  assert.equal(contrast('#f1efe7', '#f1efe7'), 1)
  assert.ok(contrast('#f1efe7', '#1a1822') > 15)
})

test('a white shirt with navy trim prints navy, with no band', () => {
  assert.deepEqual(printColours(kit({ shirt: COLOURS.white, trim: COLOURS.navy })), { print: COLOURS.navy, band: null })
})

test('a red shirt with white trim prints white, with no band', () => {
  assert.deepEqual(printColours(kit({ shirt: COLOURS.red, trim: COLOURS.white })), { print: COLOURS.white, band: null })
})

test('a navy shirt whose trim, shorts, socks and sleeves are navy prints white, with no band', () => {
  const navy = kit({ shirt: COLOURS.navy, trim: COLOURS.navy, shorts: COLOURS.navy, socks: COLOURS.navy, sleeve: COLOURS.navy })
  assert.deepEqual(printColours(navy), { print: '#f1efe7', band: null })
})

test('a striped shirt always prints over a band in the shirt colour, a hooped one on its middle hoop with no band', () => {
  const red = { shirt: COLOURS.red, p2: COLOURS.white, trim: COLOURS.black }
  assert.deepEqual(printColours(kit({ ...red, pat: 'stripes' })), { print: COLOURS.black, band: COLOURS.red })
  assert.deepEqual(printColours(kit({ ...red, pat: 'hoops' })), { print: COLOURS.black, band: null })
})

test('a halved or sashed shirt prints with no band where one colour reads on both, over a band where none does', () => {
  for (const pat of ['halves', 'sash'] as const) {
    assert.deepEqual(printColours(kit({ shirt: COLOURS.red, p2: COLOURS.navy, pat, trim: COLOURS.white })), { print: COLOURS.white, band: null })
    const none = kit({ shirt: COLOURS.black, p2: COLOURS.white, pat, trim: COLOURS.white, shorts: COLOURS.black, socks: COLOURS.black, sleeve: COLOURS.black })
    assert.deepEqual(printColours(none), { print: COLOURS.white, band: COLOURS.black })
  }
})

test('a black-and-white striped shirt prints one colour over a band in the shirt colour', () => {
  const striped = kit({ shirt: COLOURS.white, p2: COLOURS.black, pat: 'stripes', trim: COLOURS.black, shorts: COLOURS.black, socks: COLOURS.black, sleeve: COLOURS.black })
  assert.deepEqual(printColours(striped), { print: COLOURS.black, band: COLOURS.white })
  const reversed = kit({ shirt: COLOURS.black, p2: COLOURS.white, pat: 'stripes', trim: COLOURS.white, shorts: COLOURS.white, socks: COLOURS.white, sleeve: COLOURS.white })
  assert.deepEqual(printColours(reversed), { print: COLOURS.white, band: COLOURS.black })
})

test('a yellow-and-black striped shirt prints black over a yellow band', () => {
  const striped = kit({ shirt: '#ffe200', p2: '#000000', pat: 'stripes', trim: '#ffe200', shorts: '#000000', socks: '#000000', sleeve: '#ffe200' })
  assert.deepEqual(printColours(striped), { print: '#000000', band: '#ffe200' })
})

test('a two-word name too wide for one line is split at the space nearest the middle', () => {
  const layout = printLines('Championship League', measure, chest)
  assert.deepEqual(layout.lines, ['Championship', 'League'])
  assert.ok(layout.size >= 1.2 * (chest.width / 'Championship League'.length))
  assert.equal(layout.size, 5)
  assert.deepEqual(printLines('Big Bad Corporation', measure, chest).lines, ['Big Bad', 'Corporation'])
})

test('one word is never split', () => {
  const layout = printLines('Supercalifragilistic', measure, chest)
  assert.deepEqual(layout.lines, ['Supercalifragilistic'])
  assert.ok(layout.size <= chest.width / 'Supercalifragilistic'.length)
})

test('an opaque logo with a uniform background is not transparent and its ink is the block of another colour', () => {
  const width = 10, height = 4
  const data: number[] = []
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ink = x >= 3 && x <= 5 && y >= 1 && y <= 2
      data.push(...(ink ? [200, 210, 220, 255] : [10, 20, 30, 255]))
    }
  }
  assert.deepEqual(logoInk(data, width, height), { transparent: false, ink: { x: 3, y: 1, width: 3, height: 2 } })
})

test('a pixel differing by 20 from the background is not ink', () => {
  const data = [100, 100, 100, 255, 120, 100, 100, 255, 100, 100, 100, 255, 100, 100, 100, 255]
  assert.deepEqual(logoInk(data, 4, 1), { transparent: false, ink: null })
})

test('an opaque logo of one colour has no ink', () => {
  const data: number[] = []
  for (let i = 0; i < 3 * 2; i++) data.push(50, 60, 70, 255)
  assert.deepEqual(logoInk(data, 3, 2), { transparent: false, ink: null })
})

test('a transparent logo is transparent and every opaque pixel is ink', () => {
  const width = 5, height = 5
  const data = new Array<number>(width * height * 4).fill(0)
  const put = (x: number, y: number, r: number, g: number, b: number) => {
    const i = (y * width + x) * 4
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255
  }
  put(1, 1, 10, 10, 10)
  put(3, 4, 200, 200, 200)
  assert.deepEqual(logoInk(data, width, height), { transparent: true, ink: { x: 1, y: 1, width: 3, height: 4 } })
})

test('logoCrop grows the ink by a tenth of its height, clipped to the logo, and is the whole logo for no ink', () => {
  assert.deepEqual(logoCrop(null, 20, 30), { x: 0, y: 0, width: 20, height: 30 })
  assert.deepEqual(logoCrop({ x: 0, y: 0, width: 10, height: 10 }, 20, 20), { x: 0, y: 0, width: 11, height: 11 })
  assert.deepEqual(logoCrop({ x: 10, y: 10, width: 10, height: 10 }, 20, 20), { x: 9, y: 9, width: 11, height: 11 })
  assert.deepEqual(logoCrop({ x: 5, y: 5, width: 10, height: 10 }, 30, 30), { x: 4, y: 4, width: 12, height: 12 })
})

test('logoPlace scales the crop to fit the chest by width or height and centres it', () => {
  const chest = { cx: 60, cy: 45, width: 60, height: 26 }
  assert.deepEqual(logoPlace({ x: 5, y: 5, width: 120, height: 20 }, chest), { x: 30, y: 40, width: 60, height: 10 })
  assert.deepEqual(logoPlace({ x: 5, y: 5, width: 120, height: 52 }, chest), { x: 30, y: 32, width: 60, height: 26 })
})

const flat = (width: number, height: number, pixel: (x: number, y: number) => readonly number[]): number[] => {
  const data: number[] = []
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.push(...pixel(x, y))
  return data
}
const BG: readonly number[] = [29, 23, 18, 255]
const INK: readonly number[] = [242, 232, 216, 255]
const blockImage = () => flat(40, 10, (x, y) => (x >= 10 && x < 30 && y >= 3 && y < 7 ? INK : BG))

test('logoBackground is the border colour of a flat image, null when the border is split or mixed', () => {
  assert.deepEqual(logoBackground(blockImage(), 40, 10), [29, 23, 18])
  assert.equal(logoBackground(flat(40, 10, (x) => (x < 20 ? [200, 0, 0, 255] : [0, 0, 200, 255])), 40, 10), null)
  assert.equal(logoBackground(flat(40, 10, (x, y) => (y === 0 && x < 14 ? [200, 0, 0, 255] : BG)), 40, 10), null)
})

test('logoKey clears the background, keeps the block and fades a pixel halfway between', () => {
  const data = blockImage()
  const keyed = logoKey(data, 40, 10, [29, 23, 18])
  assert.ok(keyed)
  for (let y = 0; y < 10; y++) {
    for (let x = 0; x < 40; x++) {
      const i = (y * 40 + x) * 4
      const ink = x >= 10 && x < 30 && y >= 3 && y < 7
      assert.equal(keyed[i + 3], ink ? 255 : 0)
      assert.deepEqual([keyed[i], keyed[i + 1], keyed[i + 2]], [data[i], data[i + 1], data[i + 2]])
    }
  }
  const fadedInput = blockImage()
  fadedInput[0] = 29 + 54; fadedInput[1] = 23; fadedInput[2] = 18; fadedInput[3] = 255
  const faded = logoKey(fadedInput, 40, 10, [29, 23, 18])
  assert.ok(faded)
  assert.ok(Math.abs(faded[3] - 128) <= 2)
})

test('logoKey refuses low-contrast ink and an image with no ink', () => {
  const low = flat(10, 4, (x, y) => {
    if (x === 0 && y === 0) return [29 + 80, 23, 18, 255]
    if ((y === 1 || y === 2) && x < 10) return [29 + 40, 23, 18, 255]
    return BG
  })
  assert.equal(logoKey(low, 10, 4, [29, 23, 18]), null)
  const noInk = flat(10, 4, (x, y) => (x >= 2 && x < 8 && y >= 1 && y < 3 ? [29 + 40, 23, 18, 255] : BG))
  assert.equal(logoKey(noInk, 10, 4, [29, 23, 18]), null)
})

test('a keyed flat logo reads as transparent with the block as its ink', () => {
  const keyed = logoKey(blockImage(), 40, 10, [29, 23, 18])
  assert.ok(keyed)
  assert.deepEqual(logoInk(keyed, 40, 10), { transparent: true, ink: { x: 10, y: 3, width: 20, height: 4 } })
})
