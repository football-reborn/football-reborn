// T8: the desktop app keeps its page away from the computer. Static checks on the shell's own files; the built app is tried by
// game/desktop/test/shell.test.mjs and, on real machines, by the public workflow desktop.yml.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const DESKTOP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../desktop')
const read = (file: string): string => fs.readFileSync(path.join(DESKTOP, file), 'utf8')

test('T8: the desktop window runs its page in the sandbox, isolated and without Node', () => {
  const main = read('main.mjs')
  const windows = main.split('new BrowserWindow(').slice(1)
  assert.equal(windows.length, 1, 'one window')
  for (const line of ['contextIsolation: true', 'sandbox: true', 'nodeIntegration: false']) assert.ok(windows[0]!.includes(line), line)
  assert.doesNotMatch(main, /webSecurity|allowRunningInsecureContent|nodeIntegrationIn|enableRemoteModule|ipcMain|appendSwitch\(['"]no-sandbox/)
})

test('T8: the desktop app is built with its fuses closed', () => {
  const config = createRequire(import.meta.url)(path.join(DESKTOP, 'electron-builder.config.cjs')) as { electronFuses: unknown }
  assert.deepEqual(config.electronFuses, {
    runAsNode: false,
    onlyLoadAppFromAsar: true,
    enableEmbeddedAsarIntegrityValidation: true,
    grantFileProtocolExtraPrivileges: false,
    enableNodeOptionsEnvironmentVariable: false,
  })
})

test('T8: the desktop preload gives the page one constant and no channel', () => {
  const preload = read('preload.cjs')
  assert.equal(preload.split('exposeInMainWorld(').length, 2)
  assert.doesNotMatch(preload, /ipcRenderer|require\((?!'electron'\))/)
  assert.match(preload, /const \{ contextBridge \} = require\('electron'\)/)
})
