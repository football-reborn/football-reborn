// a career's file (`<name>.frsave`, runtime-design §13.4) and the browser's download of it. The name is built from the club and the
// season alone, folded to ASCII and cut to 40 characters, so a path or a name of path characters stays a plain file name. The
// Android app shares the file through its share sheet instead.

/** The largest save file the worker takes, `SAVE_CAPS.compressed` in `persistence/envelope.ts` (the UI may not import persistence). */
export const MAX_SAVE_BYTES = 32 * 1024 * 1024

const SPECIAL: Record<string, string> = {
  'ø': 'o', 'đ': 'd', 'ð': 'd', 'ł': 'l', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'þ': 'th', 'ı': 'i',
}

/** `football-reborn-<club>-season-<n>.frsave`: the club lower case, accents folded to ASCII, every run outside a-z0-9 one hyphen,
 *  none at the ends, at most 40 characters, `career` when nothing is left. */
export function careerFileName(club: string | null, season: number): string {
  const folded = (club ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[øđðłßæœþı]/g, (ch) => SPECIAL[ch] ?? ch)
  const slug = folded.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/g, '')
  return `football-reborn-${slug || 'career'}-season-${season}.frsave`
}

/** hands `bytes` to the browser as a download named `name`: a Blob of type application/octet-stream, an a[download] clicked, and its
 *  object URL revoked later. The Android app opens its share sheet on the file. */
export async function saveFile(name: string, bytes: Uint8Array): Promise<void> {
  if (typeof __GAME_APP__ === 'boolean' && __GAME_APP__) return (await import('./native.ts')).shareFile(name, bytes)
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)   // a slow device may still be reading it
}
