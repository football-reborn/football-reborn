// Exposes only the desktop shell's platform and file kind to the game; no IPC.
const { contextBridge } = require('electron')

const platform = process.platform === 'win32' ? 'windows' : 'linux'
const file = platform === 'windows' ? 'windows' : process.env.APPIMAGE ? 'appimage' : 'deb'

contextBridge.exposeInMainWorld('frShell', Object.freeze({ platform, file }))
