// runtime-design §12.10: the sponsor's logo read once per address from a canvas, its transparency and the part its ink fills, cut
// out as an image of its own for printing on the pre-match shirt. An opaque logo's background is keyed out when its border is of
// one colour. A logo the canvas cannot read back prints whole in its own colours; one it cannot draw at all prints the name.
import { useEffect, useState } from 'react'

import { logoBackground, logoCrop, logoInk, logoKey } from './shirt-print.ts'

/** What the shirt prints of a logo: the address of the part printed (cut to its ink), its size in pixels, and whether it prints from
 * its shape (= transparent). */
export interface LogoRead { href: string; width: number; height: number; mask: boolean }

/** The longer side of the canvas the logo is drawn into: an SVG logo stays sharp on a 3× screen once cut to its ink. */
const CANVAS_SIDE = 1024

const pending = new Map<string, Promise<LogoRead | null>>()
const results = new Map<string, LogoRead | null>()

async function load(url: string): Promise<LogoRead | null> {
  const img = new Image()
  img.src = url
  try {
    await img.decode()
  } catch {
    return null
  }
  const width = img.naturalWidth, height = img.naturalHeight
  if (!width || !height) return null
  const whole: LogoRead = { href: url, width, height, mask: false }
  const k = CANVAS_SIDE / Math.max(width, height)
  const cw = Math.round(width * k), ch = Math.round(height * k)
  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const ctx = canvas.getContext('2d')
  if (!ctx) return whole
  try {
    ctx.drawImage(img, 0, 0, cw, ch)
    const image = ctx.getImageData(0, 0, cw, ch)
    const read = logoInk(image.data, cw, ch)
    let { ink } = read
    let mask = read.transparent
    if (!read.transparent) {
      const bg = logoBackground(image.data, cw, ch)
      if (bg !== null) {
        const keyed = logoKey(image.data, cw, ch, bg)
        if (keyed !== null) {
          ctx.putImageData(new ImageData(new Uint8ClampedArray(keyed), cw, ch), 0, 0)
          ink = logoInk(keyed, cw, ch).ink
          mask = true
        }
      }
    }
    const crop = logoCrop(ink, cw, ch)
    const x = Math.floor(crop.x), y = Math.floor(crop.y)
    const w = Math.ceil(crop.x + crop.width) - x, h = Math.ceil(crop.y + crop.height) - y
    const cut = document.createElement('canvas')
    cut.width = w
    cut.height = h
    const cutCtx = cut.getContext('2d')
    if (!cutCtx) return whole
    cutCtx.drawImage(canvas, x, y, w, h, 0, 0, w, h)
    return { href: cut.toDataURL('image/png'), width: w, height: h, mask }
  } catch {
    return whole   // a canvas the logo taints: printed whole in its own colours
  }
}

/** The logo at `url` read once and memoised; null when it cannot be loaded or has no size. */
export function readLogo(url: string): Promise<LogoRead | null> {
  const known = pending.get(url)
  if (known) return known
  const p = load(url).then((r) => { results.set(url, r); return r }, () => { results.set(url, null); return null })
  pending.set(url, p)
  return p
}

/** The logo read for `url`: null when there is none or it failed, 'pending' while loading, the settled read once done. */
export function useLogoRead(url: string | null): LogoRead | null | 'pending' {
  const [, setVersion] = useState(0)
  useEffect(() => {
    if (url === null) return
    let current = true
    void readLogo(url).then(() => { if (current) setVersion((n) => n + 1) })
    return () => { current = false }
  }, [url])
  if (url === null) return null
  if (results.has(url)) return results.get(url) ?? null
  return 'pending'
}
