// gzip for the saves (runtime-design §13.2, §13.6): CompressionStream out, fed a slice of the save's text at a time, and in a
// DecompressionStream that counts the bytes it gives and stops above a cap, so a small save that expands without end (a
// decompression bomb) is refused while it is read, before it fills the worker's memory.

const streamOf = (bytes: Uint8Array) => new Blob([bytes as Uint8Array<ArrayBuffer>]).stream()

export async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await new Response(streamOf(bytes).pipeThrough(new CompressionStream('gzip'))).arrayBuffer())
}

/** How much of a save's text gzipText encodes and compresses between two turns of the event loop: about 25 ms of a worker. */
export const GZIP_SLICE = 1 << 19

/**
 * gzip of `text`'s UTF-8, a slice at a time with `pause` (a turn of the worker's event loop) after each, so a save of the
 * four-league world compresses while the worker answers the UI between slices. A slice never ends inside a surrogate pair, so the
 * bytes are the UTF-8 of the whole text.
 */
export async function gzipText(text: string, pause: () => Promise<void>, slice = GZIP_SLICE): Promise<Uint8Array> {
  const cs = new CompressionStream('gzip'), out = new Response(cs.readable).arrayBuffer(), writer = cs.writable.getWriter()
  out.catch(() => {})   // a failed write rejects both; the write's rejection is the one thrown
  const utf8 = new TextEncoder()
  for (let at = 0; at < text.length;) {
    let end = Math.min(text.length, at + slice)
    const last = text.charCodeAt(end - 1)
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end++
    await writer.write(utf8.encode(text.slice(at, end)))
    at = end
    await pause()
  }
  await writer.close()
  return new Uint8Array(await out)
}

/** The bytes `gz` decompresses to; `too-large` past `cap` bytes; `garbled` when it is no gzip or ends early. */
export async function gunzipCapped(gz: Uint8Array, cap: number): Promise<Uint8Array | 'too-large' | 'garbled'> {
  if (gz.length < 2 || gz[0] !== 0x1f || gz[1] !== 0x8b) return 'garbled'
  const reader = streamOf(gz).pipeThrough(new DecompressionStream('gzip')).getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      if (total > cap) {
        await reader.cancel().catch(() => {})
        return 'too-large'
      }
      chunks.push(value)
    }
  } catch {
    return 'garbled'
  }
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}

/** the base64 text of `bytes`, in chunks so a large report does not overflow the call stack. */
export function base64Of(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}

/** the bytes of base64 `text`; throws when `text` is not base64. */
export function bytesOfBase64(text: string): Uint8Array {
  const binary = atob(text), out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}
