// One SHA-256 of the app's web bundle, the same value for the bundle folder, for assets/public/ in an APK and for bundle/ in the
// desktop app.asar: the files sorted by their relative path, each hashed as path, NUL, byte length, NUL and content. Files
// Capacitor adds to the APK's assets/public (cordova.js, cordova_plugins.js, native-bridge.js and the like) are left out by name.
//   node scripts/app-bundle-hash.ts <folder | apk | app.asar>
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'

export interface BundleFile { path: string; content: Buffer }

/** The names Capacitor adds to an APK's assets/public; they are not part of the web bundle. */
export const CAPACITOR_FILES = new Set([
  'cordova.js', 'cordova_plugins.js', 'native-bridge.js', 'capacitor.js', 'display-features.js', 'capacitor.plugins.json',
])

/** Whether `rel` is a file Capacitor adds to assets/public (also its cordova plugins folder). */
export const isCapacitorFile = (rel: string): boolean => CAPACITOR_FILES.has(rel) || rel.startsWith('plugins/')

/** One SHA-256 of `files`: sorted by relative path, each as path, NUL, byte length, NUL and content. */
export function hashBundle(files: Iterable<BundleFile>): string {
  const sorted = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const hash = createHash('sha256')
  for (const file of sorted) {
    hash.update(file.path, 'utf8')
    hash.update('\0')
    hash.update(String(file.content.length))
    hash.update('\0')
    hash.update(file.content)
  }
  return hash.digest('hex')
}

/** Every file under `dir`, its relative path in POSIX form. */
export function folderFiles(dir: string): BundleFile[] {
  const out: BundleFile[] = []
  const walk = (abs: string, rel: string): void => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const childAbs = path.join(abs, entry.name)
      const childRel = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(childAbs, childRel)
      else if (entry.isFile()) out.push({ path: childRel, content: fs.readFileSync(childAbs) })
    }
  }
  walk(dir, '')
  return out
}

const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50

/** The files under `prefix` in a zip archive, skipping Capacitor's added files when `skipCapacitor` is true. */
function zipFiles(buf: Buffer, prefix: string, skipCapacitor: boolean): BundleFile[] {
  let at = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === EOCD) { at = i; break }
  }
  if (at < 0) throw new Error('not a zip file: no end of central directory')
  const count = buf.readUInt16LE(at + 10)
  const cdOffset = buf.readUInt32LE(at + 16)
  if (count === 0xffff || cdOffset === 0xffffffff) throw new Error('zip64 archives are not supported')
  const out: BundleFile[] = []
  let pos = cdOffset
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(pos) !== CENTRAL) throw new Error('not a zip file: bad central directory entry')
    const method = buf.readUInt16LE(pos + 10)
    const compressed = buf.readUInt32LE(pos + 20)
    const nameLen = buf.readUInt16LE(pos + 28)
    const extraLen = buf.readUInt16LE(pos + 30)
    const commentLen = buf.readUInt16LE(pos + 32)
    const localOffset = buf.readUInt32LE(pos + 42)
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8')
    pos += 46 + nameLen + extraLen + commentLen
    if (!name.startsWith(prefix) || name.endsWith('/')) continue
    const rel = name.slice(prefix.length)
    if (skipCapacitor && isCapacitorFile(rel)) continue
    if (buf.readUInt32LE(localOffset) !== LOCAL) throw new Error(`not a zip file: bad local header for ${name}`)
    const localNameLen = buf.readUInt16LE(localOffset + 26)
    const localExtraLen = buf.readUInt16LE(localOffset + 28)
    const start = localOffset + 30 + localNameLen + localExtraLen
    const raw = buf.subarray(start, start + compressed)
    let content: Buffer
    if (method === 0) content = Buffer.from(raw)
    else if (method === 8) content = inflateRawSync(raw)
    else throw new Error(`zip entry ${name}: unsupported compression method ${method}`)
    out.push({ path: rel, content })
  }
  return out
}

/** The files under `bundle/` in an Electron asar archive. */
function asarFiles(buf: Buffer): BundleFile[] {
  if (buf.length < 16) throw new Error('not an asar archive: too short')
  const headerSize = buf.readUInt32LE(4)
  const header = buf.subarray(8, 8 + headerSize)
  if (header.length < 8) throw new Error('not an asar archive: no header')
  const jsonLen = header.readUInt32LE(4)
  const tree = JSON.parse(header.subarray(8, 8 + jsonLen).toString('utf8')) as { files?: Record<string, AsarNode> }
  const dataOffset = 8 + headerSize
  const out: BundleFile[] = []
  const walk = (node: AsarNode, rel: string): void => {
    if (node.files) {
      for (const [name, child] of Object.entries(node.files)) walk(child, rel ? `${rel}/${name}` : name)
      return
    }
    if (node.link || typeof node.offset !== 'string' || typeof node.size !== 'number') return
    const start = dataOffset + Number(node.offset)
    out.push({ path: rel, content: Buffer.from(buf.subarray(start, start + node.size)) })
  }
  const bundle = tree.files?.bundle
  if (!bundle) throw new Error('the asar archive holds no bundle/ folder')
  walk(bundle, '')
  return out
}

interface AsarNode { files?: Record<string, AsarNode>; size?: number; offset?: string; link?: string }

/** The hash of a bundle folder. */
export const hashFolder = (dir: string): string => hashBundle(folderFiles(dir))

/** The hash of assets/public/ in an APK, without the files Capacitor adds. */
export const hashApk = (file: string): string => hashBundle(zipFiles(fs.readFileSync(file), 'assets/public/', true))

/** The hash of bundle/ in an app.asar. */
export const hashAsar = (file: string): string => hashBundle(asarFiles(fs.readFileSync(file)))

/** The hash of a bundle folder, an APK or an app.asar. */
export function bundleHash(target: string): string {
  const stat = fs.statSync(target, { throwIfNoEntry: false })
  if (!stat) throw new Error(`${target} does not exist`)
  if (stat.isDirectory()) return hashFolder(target)
  if (target.endsWith('.apk') || target.endsWith('.zip')) return hashApk(target)
  if (target.endsWith('.asar')) return hashAsar(target)
  throw new Error(`${target} is not a bundle folder, an APK or an app.asar`)
}

if (import.meta.main) {
  const target = process.argv[2]
  if (!target) {
    console.error('usage: node scripts/app-bundle-hash.ts <folder | apk | app.asar>')
    process.exit(2)
  }
  try {
    console.log(bundleHash(path.resolve(target)))
  } catch (error) {
    console.error(`app-bundle-hash: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
}
