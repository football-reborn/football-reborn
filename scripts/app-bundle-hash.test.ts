// scripts/app-bundle-hash.ts on small made files: one hash for the bundle folder, assets/public/ in an APK and bundle/ in an asar.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { deflateRawSync } from 'node:zlib'

import { bundleHash, hashApk, hashAsar, hashBundle, hashFolder } from './app-bundle-hash.ts'

function write(dir: string, rel: string, content: string | Buffer): void {
  const file = path.join(dir, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
}

interface Entry { name: string; data: Buffer; method?: number }

/** A small zip with stored and deflated entries and the central directory our reader needs. */
function makeZip(entries: Entry[]): Buffer {
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8')
    const method = e.method ?? 0
    const data = method === 8 ? deflateRawSync(e.data) : e.data
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(e.data.length, 22)
    local.writeUInt16LE(name.length, 26)
    locals.push(local, name, data)
    const cd = Buffer.alloc(46)
    cd.writeUInt32LE(0x02014b50, 0)
    cd.writeUInt16LE(20, 4)
    cd.writeUInt16LE(20, 6)
    cd.writeUInt16LE(0x0800, 8)
    cd.writeUInt16LE(method, 10)
    cd.writeUInt32LE(data.length, 20)
    cd.writeUInt32LE(e.data.length, 24)
    cd.writeUInt16LE(name.length, 28)
    cd.writeUInt32LE(offset, 42)
    central.push(cd, name)
    offset += local.length + name.length + data.length
  }
  const cdBuf = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cdBuf, eocd])
}

const align4 = (n: number): number => n + ((4 - (n % 4)) % 4)

/** A small asar holding the given bundle files and a root file that is not part of the bundle. */
function makeAsar(files: { path: string; content: Buffer }[]): Buffer {
  const root: Record<string, { size?: number; offset?: string; files?: Record<string, unknown> }> = {
    main: { size: 4, offset: '0' },
  }
  const bundle: Record<string, unknown> = {}
  let offset = 4
  const bodies: Buffer[] = [Buffer.from('main')]
  for (const f of files) {
    const parts = f.path.split('/')
    let node = bundle
    for (const part of parts.slice(0, -1)) {
      if (!node[part]) node[part] = { files: {} }
      node = (node[part] as { files: Record<string, unknown> }).files
    }
    node[parts[parts.length - 1]!] = { size: f.content.length, offset: String(offset) }
    bodies.push(f.content)
    offset += f.content.length
  }
  root.bundle = { files: bundle }
  const json = Buffer.from(JSON.stringify({ files: root }), 'utf8')
  const payloadSize = 4 + align4(json.length)
  const headerBuf = Buffer.alloc(4 + payloadSize)
  headerBuf.writeUInt32LE(payloadSize, 0)
  headerBuf.writeUInt32LE(json.length, 4)
  json.copy(headerBuf, 8)
  const sizeBuf = Buffer.alloc(8)
  sizeBuf.writeUInt32LE(4, 0)
  sizeBuf.writeUInt32LE(headerBuf.length, 4)
  return Buffer.concat([sizeBuf, headerBuf, ...bodies])
}

test('the folder, the APK and the asar give one hash; Capacitor files and files outside the bundle are left out', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-bundle-hash-'))
  try {
    const files = [
      { path: 'index.html', content: Buffer.from('<!doctype html><title>x</title>\n') },
      { path: 'assets/main-abc.js', content: Buffer.from('console.log(1)\n') },
      { path: 'assets/nested/data.json', content: Buffer.from('{"x":1}\n') },
      { path: 'data/runtime-pack.json', content: Buffer.from('{"people":[]}') },
    ]
    const folder = path.join(dir, 'bundle')
    for (const f of files) write(folder, f.path, f.content)
    const expected = hashFolder(folder)

    const apk = path.join(dir, 'app.apk')
    fs.writeFileSync(apk, makeZip([
      { name: 'AndroidManifest.xml', data: Buffer.from('manifest') },
      { name: 'assets/public/index.html', data: files[0]!.content, method: 8 },
      { name: 'assets/public/cordova.js', data: Buffer.from('cordova') },
      { name: 'assets/public/cordova_plugins.js', data: Buffer.from('cordova plugins') },
      { name: 'assets/public/native-bridge.js', data: Buffer.from('bridge') },
      { name: 'assets/public/plugins/x.js', data: Buffer.from('plugin') },
      { name: 'assets/public/assets/', data: Buffer.alloc(0) },
      { name: 'assets/public/assets/main-abc.js', data: files[1]!.content, method: 8 },
      { name: 'assets/public/assets/nested/data.json', data: files[2]!.content },
      { name: 'assets/public/data/runtime-pack.json', data: files[3]!.content, method: 8 },
    ]))
    assert.equal(hashApk(apk), expected)
    assert.equal(bundleHash(apk), expected)

    const asar = path.join(dir, 'app.asar')
    fs.writeFileSync(asar, makeAsar(files))
    assert.equal(hashAsar(asar), expected)
    assert.equal(bundleHash(asar), expected)
    assert.equal(bundleHash(folder), expected)

    const changed = path.join(dir, 'changed')
    for (const f of files) write(changed, f.path, f.content)
    write(changed, 'assets/main-abc.js', 'console.log(2)\n')
    assert.notEqual(hashFolder(changed), expected)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('the hash does not depend on the order the files are given in', () => {
  const files = [
    { path: 'b.txt', content: Buffer.from('b') },
    { path: 'a.txt', content: Buffer.from('a') },
    { path: 'a/b.txt', content: Buffer.from('ab') },
  ]
  assert.equal(hashBundle(files), hashBundle([...files].reverse()))
  assert.notEqual(hashBundle(files), hashBundle([{ path: 'a.txt', content: Buffer.from('a') }]))
})
