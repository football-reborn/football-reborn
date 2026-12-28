// electron-builder configuration for the desktop shell: the bundle copy and shell in app.asar, version from game/package.json.
const { readFileSync } = require('node:fs')
const path = require('node:path')

const version = JSON.parse(readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).version

module.exports = {
  appId: 'com.footballreborn.game',
  productName: 'Football Reborn',
  extraMetadata: { version },
  publish: null,
  directories: { output: 'out' },
  files: ['main.mjs', 'preload.cjs', 'csp.mjs', 'csp.json', 'bundle/**/*'],
  asar: true,
  electronFuses: {
    runAsNode: false,
    onlyLoadAppFromAsar: true,
    enableEmbeddedAsarIntegrityValidation: true,
    grantFileProtocolExtraPrivileges: false,
    enableNodeOptionsEnvironmentVariable: false,
  },
  win: {
    icon: '../src/assets/marks/icon-512.png',
    target: [{ target: 'nsis', arch: ['x64'] }],
    artifactName: 'football-reborn-${version}-windows.${ext}',
  },
  nsis: {
    perMachine: false,
    deleteAppDataOnUninstall: false,
  },
  toolsets: { appimage: process.env.FR_APPIMAGE_TOOLSET || '1.0.3' },
  linux: {
    maintainer: 'Football Reborn <noreply@footballreborn.com>',
    syncDesktopName: true,
    category: 'Game',
    icon: '../src/assets/marks/icon-512.png',
    executableName: 'football-reborn',
    target: [
      { target: 'AppImage', arch: ['x64'] },
      { target: 'deb', arch: ['x64'] },
      { target: 'dir', arch: ['x64'] },
    ],
    artifactName: 'football-reborn-${version}-linux.${ext}',
  },
}
